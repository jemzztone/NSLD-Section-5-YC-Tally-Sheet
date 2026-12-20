import { roundTo, effectiveRankPoints } from '@tally/shared';
import { ensureManualTallySchema } from './manualTallySchema.js';

/**
 * Compute General Tally Sheets (Team Events vs Local Church Competitions)
 * from PUBLISHED judged competitions AND PUBLISHED manual tally events (e.g. ball games, board games).
 */
export async function computeGeneralTally(db) {
  await ensureManualTallySchema(db);

  const [
    { rows: teamRows },
    { rows: compRows },
    { rows: manualEventRows },
    { rows: manualScoreRows },
  ] = await Promise.all([
    db.query('SELECT id, name, scope FROM teams ORDER BY name ASC, id ASC'),
    db.query(
      `SELECT c.id, c.name, c.category, c.scope, c.entry_type, c.rank_points, r.data, r.finalized_at
         FROM competitions c
         JOIN result_snapshots r ON r.competition_id = c.id AND r.active
        WHERE c.status = 'published'
        ORDER BY r.finalized_at ASC, c.id ASC`,
    ),
    db.query(
      `SELECT id, name, scope, created_at, updated_at
         FROM manual_tally_events
        WHERE published = true
        ORDER BY created_at ASC, id ASC`,
    ),
    db.query(
      `SELECT event_id, team_id, points, rank_label
         FROM manual_tally_scores`,
    ),
  ]);

  const scoresByManualEvent = new Map();
  for (const s of manualScoreRows) {
    if (!scoresByManualEvent.has(s.event_id)) scoresByManualEvent.set(s.event_id, []);
    scoresByManualEvent.get(s.event_id).push(s);
  }

  const buildScope = (scope) => {
    const scopeTeams = teamRows.filter((t) => t.scope === scope);
    const scopeComps = compRows.filter((c) => c.scope === scope);
    const scopeManualEvents = manualEventRows.filter((e) => e.scope === scope);

    const byTeam = new Map(scopeTeams.map((t) => [t.id, {
      teamId: t.id,
      name: t.name,
      totalPoints: 0,
      competitionPoints: {},
    }]));

    for (const comp of scopeComps) {
      const rp = effectiveRankPoints(comp.rank_points);
      const snapshotRows = comp.data?.rows || [];
      for (const r of snapshotRows) {
        if (!r.teamId || r.rank === null || r.rank === undefined) continue;
        let entry = byTeam.get(r.teamId);
        if (!entry && r.teamName) {
          entry = { teamId: r.teamId, name: r.teamName, totalPoints: 0, competitionPoints: {} };
          byTeam.set(r.teamId, entry);
        }
        if (!entry) continue;

        const rawPts = rp[String(r.rank)];
        const pts = rawPts !== undefined && rawPts !== null && Number.isFinite(Number(rawPts)) ? Number(rawPts) : 0;
        if (!entry.competitionPoints[comp.id]) {
          entry.competitionPoints[comp.id] = { points: 0, ranks: [] };
        }
        entry.competitionPoints[comp.id].points = roundTo(entry.competitionPoints[comp.id].points + pts, 4);
        entry.competitionPoints[comp.id].ranks.push(r.rank);
        entry.totalPoints = roundTo(entry.totalPoints + pts, 4);
      }
    }

    for (const ev of scopeManualEvents) {
      const colKey = `manual-${ev.id}`;
      const evScores = scoresByManualEvent.get(ev.id) || [];
      for (const s of evScores) {
        const entry = byTeam.get(s.team_id);
        if (!entry) continue;
        const pts = Number.isFinite(Number(s.points)) ? Number(s.points) : 0;
        entry.competitionPoints[colKey] = {
          points: roundTo(pts, 4),
          ranks: [],
          label: s.rank_label || null,
        };
        entry.totalPoints = roundTo(entry.totalPoints + pts, 4);
      }
    }

    const standings = [...byTeam.values()].sort(
      (a, b) => b.totalPoints - a.totalPoints || a.name.localeCompare(b.name),
    );
    for (let i = 0; i < standings.length; i++) {
      if (i > 0 && standings[i].totalPoints === standings[i - 1].totalPoints) {
        standings[i].rank = standings[i - 1].rank;
      } else {
        standings[i].rank = i + 1;
      }
    }

    const judgedCols = scopeComps.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      entryType: c.entry_type,
      rankPoints: effectiveRankPoints(c.rank_points),
      finalizedAt: c.finalized_at,
      isManual: false,
    }));

    const manualCols = scopeManualEvents.map((e) => ({
      id: `manual-${e.id}`,
      name: e.name,
      category: scope === 'church' ? 'Per Local Church' : 'Per Team',
      entryType: 'group',
      rankPoints: {},
      finalizedAt: e.updated_at,
      isManual: true,
    }));

    return {
      scope,
      competitions: [...judgedCols, ...manualCols],
      standings,
    };
  };

  return {
    team: buildScope('team'),
    church: buildScope('church'),
    generatedAt: new Date().toISOString(),
  };
}
