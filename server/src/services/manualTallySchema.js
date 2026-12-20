let schemaReadyPromise = null;

/**
 * Idempotently ensure the manual_tally_events and manual_tally_scores tables exist.
 * Checks pg catalog first and serializes DDL with an advisory lock to prevent concurrent cold-start races.
 */
export function ensureManualTallySchema(db) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const { rows } = await db.query(
        "SELECT to_regclass('public.manual_tally_events') AS ev, to_regclass('public.manual_tally_scores') AS sc",
      );
      if (rows[0]?.ev && rows[0]?.sc) return;

      await db.query('SELECT pg_advisory_lock(727002)');
      try {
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
      } finally {
        await db.query('SELECT pg_advisory_unlock(727002)').catch(() => {});
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}
