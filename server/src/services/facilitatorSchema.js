import { ensureManualTallySchema } from './manualTallySchema.js';

let facilitatorSchemaPromise = null;

/**
 * Idempotently ensure the facilitators and assignment tables exist.
 * Checks pg catalog first and serializes DDL with an advisory lock.
 */
export function ensureFacilitatorSchema(db) {
  if (!facilitatorSchemaPromise) {
    facilitatorSchemaPromise = (async () => {
      await ensureManualTallySchema(db);
      const { rows } = await db.query(
        `SELECT to_regclass('public.facilitators') AS f,
                to_regclass('public.facilitator_competitions') AS fc,
                to_regclass('public.facilitator_manual_events') AS fm`,
      );
      if (rows[0]?.f && rows[0]?.fc && rows[0]?.fm) return;

      await db.query('SELECT pg_advisory_lock(727003)');
      try {
        await db.query(`
          CREATE TABLE IF NOT EXISTS facilitators (
            id            SERIAL PRIMARY KEY,
            username      TEXT NOT NULL UNIQUE CHECK (char_length(username) BETWEEN 3 AND 60),
            name          TEXT NOT NULL DEFAULT '' CHECK (char_length(name) <= 120),
            password_hash TEXT NOT NULL,
            created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
          )
        `);
        await db.query(`
          CREATE TABLE IF NOT EXISTS facilitator_competitions (
            facilitator_id INTEGER NOT NULL REFERENCES facilitators(id) ON DELETE CASCADE,
            competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
            PRIMARY KEY (facilitator_id, competition_id)
          )
        `);
        await db.query(`
          CREATE TABLE IF NOT EXISTS facilitator_manual_events (
            facilitator_id INTEGER NOT NULL REFERENCES facilitators(id) ON DELETE CASCADE,
            event_id       INTEGER NOT NULL REFERENCES manual_tally_events(id) ON DELETE CASCADE,
            PRIMARY KEY (facilitator_id, event_id)
          )
        `);
      } finally {
        await db.query('SELECT pg_advisory_unlock(727003)').catch(() => {});
      }
    })().catch((err) => {
      facilitatorSchemaPromise = null;
      throw err;
    });
  }
  return facilitatorSchemaPromise;
}
