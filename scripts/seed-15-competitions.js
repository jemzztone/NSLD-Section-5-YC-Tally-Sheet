/**
 * Seeds 15 sample published competitions (manual tally events) + teams/churches
 * into the configured DATABASE_URL (for local print-sheet stress testing).
 * Usage: node scripts/seed-15-competitions.js
 */
import { query, closePool } from '../server/src/db/pool.js';
import { ensureManualTallySchema } from '../server/src/services/manualTallySchema.js';

const SAMPLE_TEAMS = ['Team Abel', 'Team Isaac', 'Team Jacob', 'Team Joseph'];
const SAMPLE_EVENTS = [
  'Basketball', 'Volleyball', 'Pickleball', 'Badminton', 'Table Tennis',
  'Chess', 'Scrabble', 'Word Factory', 'Bible Quiz Bee', 'Preaching',
  'Singing Solo', 'Acoustic Band', 'Spoken Word', 'Poster Making', 'Quiz Show',
];
const POINTS_ORDER = [10, 8, 4, 2];

async function run() {
  await ensureManualTallySchema({ query });

  const teamIds = [];
  for (const name of SAMPLE_TEAMS) {
    const { rows } = await query(
      `INSERT INTO teams (name, scope) VALUES ($1, 'team')
       ON CONFLICT (scope, name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [name],
    );
    teamIds.push(rows[0].id);
  }

  for (let i = 0; i < SAMPLE_EVENTS.length; i++) {
    const evName = `[TEST] ${SAMPLE_EVENTS[i]}`;
    const existing = await query('SELECT id FROM manual_tally_events WHERE name = $1 AND scope = $2', [evName, 'team']);
    const eventId = existing.rows[0]
      ? existing.rows[0].id
      : (await query(
        'INSERT INTO manual_tally_events (name, scope, published) VALUES ($1, $2, true) RETURNING id',
        [evName, 'team'],
      )).rows[0].id;

    for (let t = 0; t < teamIds.length; t++) {
      const pts = POINTS_ORDER[(t + i) % POINTS_ORDER.length];
      await query(
        `INSERT INTO manual_tally_scores (event_id, team_id, points, rank_label)
         VALUES ($1, $2, $3, '')
         ON CONFLICT (event_id, team_id) DO UPDATE SET points = EXCLUDED.points, updated_at = now()`,
        [eventId, teamIds[t], pts],
      );
    }
  }

  console.log(`Seeded ${SAMPLE_EVENTS.length} test competitions across ${teamIds.length} teams.`);
  await closePool();
}

run().catch(async (err) => {
  console.error(err);
  await closePool();
  process.exit(1);
});
