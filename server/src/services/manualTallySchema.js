let schemaReadyPromise = null;

/**
 * Idempotently ensure the manual_tally_events and manual_tally_scores tables exist.
 * Safe in serverless environments even if migration 004 has not been executed manually yet.
 */
export function ensureManualTallySchema(db) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS manual_tally_events (
          id         SERIAL PRIMARY KEY,
          name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
          scope      TEXT NOT NULL CHECK (scope IN ('team', 'church')),
          published  BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await db.query(`
        CREATE INDEX IF NOT EXISTS manual_tally_events_scope_idx
          ON manual_tally_events (scope, created_at)
      `);
      await db.query(`
        CREATE TABLE IF NOT EXISTS manual_tally_scores (
          event_id   INTEGER NOT NULL REFERENCES manual_tally_events(id) ON DELETE CASCADE,
          team_id    INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
          points     NUMERIC(10, 4) NOT NULL DEFAULT 0 CHECK (points >= 0),
          rank_label TEXT NOT NULL DEFAULT '' CHECK (char_length(rank_label) <= 40),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (event_id, team_id)
        )
      `);
      await db.query(`
        CREATE INDEX IF NOT EXISTS manual_tally_scores_team_idx
          ON manual_tally_scores (team_id)
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}
