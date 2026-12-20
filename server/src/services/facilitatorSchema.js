let facilitatorSchemaPromise = null;

/**
 * Idempotently ensure the facilitators table exists.
 * Checks pg catalog first and serializes DDL with an advisory lock.
 */
export function ensureFacilitatorSchema(db) {
  if (!facilitatorSchemaPromise) {
    facilitatorSchemaPromise = (async () => {
      const { rows } = await db.query("SELECT to_regclass('public.facilitators') AS tbl");
      if (rows[0]?.tbl) return;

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
