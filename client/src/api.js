import {
  isOfflineError,
  saveCachedGet,
  loadCachedGet,
  clearPrivateCache,
  enqueueMutation,
} from './offlineQueue.js';

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

function buildOptimisticResult(method, path, body) {
  // Judge score save
  if (method === 'PUT' && path === '/judge/scores') {
    return { ok: true, savedAt: new Date().toISOString(), _queuedOffline: true };
  }
  // Judge per-contestant submit
  const judgeSub = /^\/judge\/contestants\/(\d+)\/submit$/.exec(path);
  if (method === 'POST' && judgeSub) {
    const cid = Number(judgeSub[1]);
    const cached = loadCachedGet('/judge/sheet');
    if (cached) {
      const nextSub = [...new Set([...(cached.submittedContestantIds || []), cid])];
      const allDone = nextSub.length >= (cached.contestants?.length || 0);
      const updated = {
        ...cached,
        submittedContestantIds: nextSub,
        judge: {
          ...cached.judge,
          submitted: allDone || cached.judge.submitted,
          submittedAt: allDone ? new Date().toISOString() : cached.judge.submittedAt,
        },
        _queuedOffline: true,
      };
      saveCachedGet('/judge/sheet', updated);
      return updated;
    }
  }
  // Manual tally score save
  const manualScore = /^\/manual-tally\/(\d+)\/scores$/.exec(path);
  if (method === 'PUT' && manualScore) {
    const eid = Number(manualScore[1]);
    const cachedList = loadCachedGet('/manual-tally') || [];
    const existing = cachedList.find((e) => e.id === eid);
    const nextScores = {};
    for (const s of body?.scores || []) {
      if (s.points !== null) nextScores[s.teamId] = { teamId: s.teamId, points: s.points, rankLabel: s.rankLabel || '' };
    }
    const updated = existing
      ? { ...existing, scores: nextScores, updatedAt: new Date().toISOString(), _queuedOffline: true }
      : { id: eid, scores: nextScores, _queuedOffline: true };
    if (existing) {
      saveCachedGet('/manual-tally', cachedList.map((e) => (e.id === eid ? updated : e)));
    }
    return updated;
  }
  // Manual tally toggle publish/update
  const manualPatch = /^\/manual-tally\/(\d+)$/.exec(path);
  if (method === 'PATCH' && manualPatch) {
    const eid = Number(manualPatch[1]);
    const cachedList = loadCachedGet('/manual-tally') || [];
    const existing = cachedList.find((e) => e.id === eid);
    if (existing) {
      const updated = { ...existing, ...body, updatedAt: new Date().toISOString(), _queuedOffline: true };
      saveCachedGet('/manual-tally', cachedList.map((e) => (e.id === eid ? updated : e)));
      return updated;
    }
  }
  return { ok: true, ...(body && typeof body === 'object' ? body : {}), _queuedOffline: true };
}

async function request(method, path, body) {
  const isGet = method === 'GET';
  const isAuth = path.startsWith('/auth/');

  if (method === 'POST' && path === '/auth/logout') {
    clearPrivateCache();
  }

  // If clearly offline before even calling fetch, handle immediately via cache or queue.
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (isGet) {
      const cached = loadCachedGet(path);
      if (cached !== null) return cached;
      if (path === '/auth/me') return { role: null };
      throw new ApiError(0, 'Offline — no cached data available for this page yet. Open it once while online to cache it.');
    }
    if (!isAuth) {
      enqueueMutation(method, path, body);
      return buildOptimisticResult(method, path, body);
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
        enqueueMutation(method, path, body);
        return buildOptimisticResult(method, path, body);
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
