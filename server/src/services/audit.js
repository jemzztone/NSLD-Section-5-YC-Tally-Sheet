export async function audit(db, { competitionId = null, actor, action, details = {} }) {
  await db.query(
    'INSERT INTO audit_log (competition_id, actor, action, details) VALUES ($1, $2, $3, $4)',
    [competitionId, actor, action, JSON.stringify(details)],
  );
}
