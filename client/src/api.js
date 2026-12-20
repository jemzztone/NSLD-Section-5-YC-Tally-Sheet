import { DEFAULT_GENERAL_AVERAGE_FORMULA, effectiveRankPoints, roundTo } from '@tally/shared';
import {
  isOfflineError,
  saveCachedGet,
  loadCachedGet,
  clearPrivateCache,
  enqueueMutation,
  nextTempId,
} from './offlineQueue.js';

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

/** Recompute cached /public/general-tally locally when teams or manual tally events change offline. */
function recomputeCachedGeneralTally() {
  const existing = loadCachedGet('/public/general-tally');
  const teams = loadCachedGet('/teams');
  const manualEvents = loadCachedGet('/manual-tally');
  if (!existing && !teams) return;

  const rebuildScope = (scope) => {
    const prevScope = existing?.[scope] || { scope, competitions: [], standings: [] };
    const judgedComps = (prevScope.competitions || []).filter((c) => !c.isManual);
    const scopeTeams = teams
      ? teams.filter((t) => t.scope === scope)
      : (prevScope.standings || []).map((s) => ({ id: s.teamId, name: s.name, scope }));
    const scopeManual = (manualEvents || []).filter((e) => e.scope === scope && e.published);

    const prevByTeam = new Map((prevScope.standings || []).map((s) => [s.teamId, s]));
    const byTeam = new Map(scopeTeams.map((t) => {
      const prev = prevByTeam.get(t.id);
      const judgedPts = {};
      let total = 0;
      if (prev?.competitionPoints) {
        for (const jc of judgedComps) {
          if (prev.competitionPoints[jc.id]) {
            judgedPts[jc.id] = prev.competitionPoints[jc.id];
            total = roundTo(total + Number(prev.competitionPoints[jc.id].points || 0), 4);
          }
        }
      }
      return [t.id, { teamId: t.id, name: t.name, totalPoints: total, competitionPoints: judgedPts }];
    }));

    for (const ev of scopeManual) {
      const colKey = `manual-${ev.id}`;
      for (const [tidStr, sc] of Object.entries(ev.scores || {})) {
        const entry = byTeam.get(Number(tidStr));
        if (!entry) continue;
        const pts = roundTo(Number(sc.points || 0), 4);
        entry.competitionPoints[colKey] = { points: pts, ranks: [], label: null };
        entry.totalPoints = roundTo(entry.totalPoints + pts, 4);
      }
    }

    const standings = [...byTeam.values()].sort(
      (a, b) => b.totalPoints - a.totalPoints || a.name.localeCompare(b.name),
    );
    for (let i = 0; i < standings.length; i++) {
      standings[i].rank = (i > 0 && standings[i].totalPoints === standings[i - 1].totalPoints)
        ? standings[i - 1].rank
        : i + 1;
    }

    const manualCols = scopeManual.map((e) => ({
      id: `manual-${e.id}`,
      name: e.name,
      category: scope === 'church' ? 'Per Local Church' : 'Per Team',
      entryType: 'group',
      rankPoints: {},
      finalizedAt: e.updatedAt || new Date().toISOString(),
      isManual: true,
    }));

    return { scope, competitions: [...judgedComps, ...manualCols], standings };
  };

  saveCachedGet('/public/general-tally', {
    team: rebuildScope('team'),
    church: rebuildScope('church'),
    generatedAt: new Date().toISOString(),
  });
}

function updateCachedComp(compId, mutator) {
  const comp = loadCachedGet(`/competitions/${compId}`);
  if (!comp) return null;
  const next = mutator({ ...comp });
  next.updatedAt = new Date().toISOString();
  saveCachedGet(`/competitions/${compId}`, next);
  const list = loadCachedGet('/competitions');
  if (Array.isArray(list)) {
    saveCachedGet('/competitions', list.map((c) => (c.id === compId ? {
      ...c,
      name: next.name,
      scope: next.scope,
      category: next.category,
      entryType: next.entryType,
      status: next.status,
      configLocked: next.configLocked,
      judgeCount: next.judgeCount,
      criteriaCount: next.criteria?.length ?? c.criteriaCount,
      contestantCount: next.contestants?.length ?? c.contestantCount,
    } : c)));
  }
  return next;
}

/**
 * Apply optimistic local cache updates for offline mutations across ALL system modules.
 * Returns { result, tempId } so temp IDs are tracked for FIFO server sync remapping.
 */
function buildOptimisticResult(method, path, body) {
  const now = new Date().toISOString();

  // 1. Judge scores & per-contestant submit
  if (method === 'PUT' && path === '/judge/scores') {
    return { result: { ok: true, savedAt: now, _queuedOffline: true } };
  }
  const judgeSub = /^\/judge\/contestants\/(-?\d+)\/submit$/.exec(path);
  if (method === 'POST' && judgeSub) {
    const cid = Number(judgeSub[1]);
    const cached = loadCachedGet('/judge/sheet');
    if (cached) {
      const nextSub = [...new Set([...(cached.submittedContestantIds || []), cid])];
      const allDone = nextSub.length >= (cached.contestants?.length || 0);
      const updated = {
        ...cached,
        submittedContestantIds: nextSub,
        judge: { ...cached.judge, submitted: allDone || cached.judge.submitted, submittedAt: allDone ? now : cached.judge.submittedAt },
        _queuedOffline: true,
      };
      saveCachedGet('/judge/sheet', updated);
      return { result: updated };
    }
  }

  // 2. Teams & Local Churches
  if (method === 'POST' && path === '/teams') {
    const tempId = nextTempId();
    const created = { id: tempId, name: body.name, scope: body.scope, createdAt: now, _queuedOffline: true };
    const list = loadCachedGet('/teams') || [];
    saveCachedGet('/teams', [...list, created]);
    recomputeCachedGeneralTally();
    return { result: created, tempId };
  }
  const teamDel = /^\/teams\/(-?\d+)$/.exec(path);
  if (method === 'DELETE' && teamDel) {
    const tid = Number(teamDel[1]);
    const list = loadCachedGet('/teams') || [];
    saveCachedGet('/teams', list.filter((t) => t.id !== tid));
    recomputeCachedGeneralTally();
    return { result: { ok: true, _queuedOffline: true } };
  }

  // 3. Manual Tally / Games
  if (method === 'POST' && path === '/manual-tally') {
    const tempId = nextTempId();
    const created = {
      id: tempId, name: body.name, scope: body.scope, published: body.published ?? true,
      createdAt: now, updatedAt: now, scores: {}, _queuedOffline: true,
    };
    const list = loadCachedGet('/manual-tally') || [];
    saveCachedGet('/manual-tally', [...list, created]);
    recomputeCachedGeneralTally();
    return { result: created, tempId };
  }
  const manualScore = /^\/manual-tally\/(-?\d+)\/scores$/.exec(path);
  if (method === 'PUT' && manualScore) {
    const eid = Number(manualScore[1]);
    const cachedList = loadCachedGet('/manual-tally') || [];
    const existing = cachedList.find((e) => e.id === eid);
    const nextScores = {};
    for (const s of body?.scores || []) {
      if (s.points !== null) nextScores[s.teamId] = { teamId: s.teamId, points: s.points, rankLabel: s.rankLabel || '' };
    }
    const updated = existing
      ? { ...existing, scores: nextScores, updatedAt: now, _queuedOffline: true }
      : { id: eid, scores: nextScores, _queuedOffline: true };
    if (existing) saveCachedGet('/manual-tally', cachedList.map((e) => (e.id === eid ? updated : e)));
    recomputeCachedGeneralTally();
    return { result: updated };
  }
  const manualId = /^\/manual-tally\/(-?\d+)$/.exec(path);
  if (manualId && method === 'PATCH') {
    const eid = Number(manualId[1]);
    const cachedList = loadCachedGet('/manual-tally') || [];
    const existing = cachedList.find((e) => e.id === eid);
    if (existing) {
      const updated = { ...existing, ...body, updatedAt: now, _queuedOffline: true };
      saveCachedGet('/manual-tally', cachedList.map((e) => (e.id === eid ? updated : e)));
      recomputeCachedGeneralTally();
      return { result: updated };
    }
  }
  if (manualId && method === 'DELETE') {
    const eid = Number(manualId[1]);
    const cachedList = loadCachedGet('/manual-tally') || [];
    saveCachedGet('/manual-tally', cachedList.filter((e) => e.id !== eid));
    recomputeCachedGeneralTally();
    return { result: { ok: true, _queuedOffline: true } };
  }

  // 4. Facilitators
  if (method === 'POST' && path === '/facilitators') {
    const tempId = nextTempId();
    const created = {
      id: tempId, username: body.username, name: body.name || '', createdAt: now,
      competitionIds: body.competitionIds || [], manualEventIds: body.manualEventIds || [], _queuedOffline: true,
    };
    const list = loadCachedGet('/facilitators') || [];
    saveCachedGet('/facilitators', [created, ...list]);
    return { result: created, tempId };
  }
  const facAssign = /^\/facilitators\/(-?\d+)\/assignments$/.exec(path);
  if (method === 'PUT' && facAssign) {
    const fid = Number(facAssign[1]);
    const list = loadCachedGet('/facilitators') || [];
    const existing = list.find((f) => f.id === fid);
    if (existing) {
      const updated = { ...existing, competitionIds: body.competitionIds || [], manualEventIds: body.manualEventIds || [], _queuedOffline: true };
      saveCachedGet('/facilitators', list.map((f) => (f.id === fid ? updated : f)));
      return { result: updated };
    }
  }
  const facDel = /^\/facilitators\/(-?\d+)$/.exec(path);
  if (method === 'DELETE' && facDel) {
    const fid = Number(facDel[1]);
    const list = loadCachedGet('/facilitators') || [];
    saveCachedGet('/facilitators', list.filter((f) => f.id !== fid));
    return { result: { ok: true, _queuedOffline: true } };
  }

  // 5. Competitions (create, settings, criteria, contestants, judges, formula, lifecycle)
  if (method === 'POST' && path === '/competitions') {
    const tempId = nextTempId();
    const scope = body.scope || 'team';
    const created = {
      id: tempId, name: body.name, description: body.description || '',
      category: body.category || (scope === 'church' ? 'Per Local Church' : 'Per Team'),
      entryType: body.entryType || 'group', scope,
      rankPoints: effectiveRankPoints(body.rankPoints, scope),
      status: 'draft', configLocked: false, configVersion: 1,
      judgeCount: 0, formula: DEFAULT_GENERAL_AVERAGE_FORMULA, formulaMode: 'builder',
      rankingOrder: 'desc', tieBreakMode: 'shared', tieBreakCriteria: [], decimalPlaces: 2,
      criteria: [], judges: [], contestants: [],
      readiness: { ready: false, errors: ['Add criteria, judges, and contestants.'], warnings: [] },
      createdAt: now, updatedAt: now, _queuedOffline: true,
    };
    saveCachedGet(`/competitions/${tempId}`, created);
    const list = loadCachedGet('/competitions') || [];
    saveCachedGet('/competitions', [{ ...created, criteriaCount: 0, contestantCount: 0, submittedCount: 0 }, ...list]);
    return { result: created, tempId };
  }

  const compMatch = /^\/competitions\/(-?\d+)(?:\/(.*))?$/.exec(path);
  if (compMatch) {
    const compId = Number(compMatch[1]);
    const sub = compMatch[2] || '';
    if (!sub && method === 'PATCH') {
      const updated = updateCachedComp(compId, (c) => ({ ...c, ...body }));
      if (updated) return { result: { ...updated, _queuedOffline: true } };
    }
    if (!sub && method === 'DELETE') {
      const list = loadCachedGet('/competitions') || [];
      saveCachedGet('/competitions', list.filter((c) => c.id !== compId));
      return { result: { ok: true, _queuedOffline: true } };
    }
    if (sub === 'criteria' && method === 'POST') {
      const tempId = nextTempId();
      const updated = updateCachedComp(compId, (c) => {
        const nextNum = (c.criteria?.length || 0) + 1;
        return {
          ...c,
          criteria: [...(c.criteria || []), { id: tempId, code: `C${nextNum}`, name: body.name, description: body.description || '', maxScore: body.maxScore, weight: body.weight ?? null, position: nextNum - 1 }],
        };
      });
      if (updated) return { result: { ...updated, _queuedOffline: true }, tempId };
    }
    const critDel = /^criteria\/(-?\d+)$/.exec(sub);
    if (critDel && method === 'DELETE') {
      const cid = Number(critDel[1]);
      const updated = updateCachedComp(compId, (c) => ({ ...c, criteria: (c.criteria || []).filter((x) => x.id !== cid) }));
      if (updated) return { result: { ...updated, _queuedOffline: true } };
    }
    if (sub === 'contestants' && method === 'POST') {
      const tempId = nextTempId();
      const teams = loadCachedGet('/teams') || [];
      const tm = teams.find((t) => t.id === body.teamId);
      const updated = updateCachedComp(compId, (c) => ({
        ...c,
        contestants: [...(c.contestants || []), { id: tempId, name: body.name, affiliation: body.affiliation || tm?.name || '', teamId: body.teamId ?? null, teamName: tm?.name ?? null, position: (c.contestants?.length || 0) }],
      }));
      if (updated) return { result: { ...updated, _queuedOffline: true }, tempId };
    }
    const ctMatch = /^contestants\/(-?\d+)$/.exec(sub);
    if (ctMatch && method === 'PATCH') {
      const cid = Number(ctMatch[1]);
      const updated = updateCachedComp(compId, (c) => ({
        ...c,
        contestants: (c.contestants || []).map((x) => (x.id === cid ? { ...x, ...body } : x)),
      }));
      if (updated) return { result: { ...updated, _queuedOffline: true } };
    }
    if (ctMatch && method === 'DELETE') {
      const cid = Number(ctMatch[1]);
      const updated = updateCachedComp(compId, (c) => ({ ...c, contestants: (c.contestants || []).filter((x) => x.id !== cid) }));
      if (updated) return { result: { ...updated, _queuedOffline: true } };
    }
    if (sub === 'formula' && method === 'PUT') {
      const updated = updateCachedComp(compId, (c) => ({ ...c, formula: body.formula, formulaMode: body.mode || c.formulaMode }));
      if (updated) return { result: { ...updated, _queuedOffline: true } };
    }
    if (sub === 'judges' && method === 'PUT') {
      const updated = updateCachedComp(compId, (c) => {
        const count = Number(body.count);
        const existing = c.judges || [];
        const judges = Array.from({ length: count }, (_, idx) => existing[idx] || { id: nextTempId(), number: idx + 1, name: '', hasCode: false, submitted: false });
        return { ...c, judgeCount: count, judges };
      });
      if (updated) return { result: { ...updated, _queuedOffline: true } };
    }
    if (['open', 'close', 'finalize', 'publish', 'unpublish', 'reopen', 'unlock'].includes(sub) && method === 'POST') {
      const statusMap = { open: 'open', close: 'draft', finalize: 'finalized', publish: 'published', unpublish: 'finalized', reopen: 'open' };
      const updated = updateCachedComp(compId, (c) => ({
        ...c,
        status: statusMap[sub] || c.status,
        configLocked: sub === 'unlock' ? false : c.configLocked,
      }));
      if (updated) return { result: { ...updated, _queuedOffline: true } };
    }
  }

  return { result: { ok: true, ...(body && typeof body === 'object' ? body : {}), _queuedOffline: true } };
}

async function request(method, path, body) {
  const isGet = method === 'GET';
  const isAuth = path.startsWith('/auth/');

  if (method === 'POST' && path === '/auth/logout') {
    clearPrivateCache();
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (isGet) {
      const cached = loadCachedGet(path);
      if (cached !== null) return cached;
      if (path === '/auth/me') return { role: null };
      throw new ApiError(0, 'Offline — no cached data available for this page yet. Open it once while online to cache it.');
    }
    if (!isAuth) {
      const { result, tempId } = buildOptimisticResult(method, path, body);
      enqueueMutation(method, path, body, tempId ?? null);
      return result;
    }
    if (path === '/auth/logout') return { ok: true };
    throw new ApiError(0, 'Sign-in requires an internet connection.');
  }

  const opts = {
    method,
    credentials: 'include',
    headers: {},
  };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`/api${path}`, opts);
  } catch (err) {
    if (isOfflineError(err)) {
      if (isGet) {
        const cached = loadCachedGet(path);
        if (cached !== null) return cached;
        if (path === '/auth/me') return { role: null };
      } else if (!isAuth) {
        const { result, tempId } = buildOptimisticResult(method, path, body);
        enqueueMutation(method, path, body, tempId ?? null);
        return result;
      }
    }
    throw new ApiError(0, 'Network unavailable. Please check your connection.');
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && !isAuth && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    }
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`, data?.details);
  }

  if (isGet && data !== null) {
    saveCachedGet(path, data);
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b = {}) => request('POST', p, b),
  put: (p, b = {}) => request('PUT', p, b),
  patch: (p, b = {}) => request('PATCH', p, b),
  del: (p, b) => request('DELETE', p, b),
};
