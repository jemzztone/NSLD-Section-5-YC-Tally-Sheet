import { roundTo } from '@tally/shared';

/**
 * Compute General Tally Sheets (Team Events vs Local Church Competitions)
 * from PUBLISHED competitions only, using each competition's configured rank_points.
 */
export async function computeGeneralTally(db) {
  const [{ rows: teamRows }, { rows: compRows }] = await Promise.all([
    db.query('SELECT id, name, scope FROM teams ORDER BY name ASC, id ASC'),
    db.query(
      `SELECT c.id, c.name, c.category, c.scope, c.entry_type, c.rank_points, r.data, r.finalized_at
         FROM competitions c
         JOIN result_snapshots r ON r.competition_id = c.id AND r.active
        WHERE c.status = 'published'
        ORDER BY r.finalized_at ASC, c.id ASC`,
    ),
  ]);

  const buildScope = (scope) => {
    const scopeTeams = teamRows.filter((t) => t.scope === scope);
    const scopeComps = compRows.filter((c) => c.scope === scope);
    const byTeam = new Map(scopeTeams.map((t) => [t.id, {
      teamId: t.id,
      name: t.name,
      totalPoints: 0,
      competitionPoints: {},
    }]));

    for (const comp of scopeComps) {
      const rp = comp.rank_points || {};
      const snapshotRows = comp.data?.rows || [];
      for (const r of snapshotRows) {
        if (!r.teamId || r.rank === null || r.rank === undefined) continue;
        // Include teams even if deleted after snapshot? Only track registered teams in master list,
        // or add a fallback row if teamName was snapshotted.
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

    return {
      scope,
      competitions: scopeComps.map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        entryType: c.entry_type,
        rankPoints: c.rank_points || {},
        finalizedAt: c.finalized_at,
      })),
      standings,
    };
  };

  return {
    team: buildScope('team'),
    church: buildScope('church'),
    generatedAt: new Date().toISOString(),
  };
}
