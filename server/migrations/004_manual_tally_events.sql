-- 004_manual_tally_events.sql
-- Adds manual General Tally events for non-judged competitions (e.g. ball games, board games)
-- where administrators directly input points per Team or Local Church.

CREATE TABLE IF NOT EXISTS manual_tally_events (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  scope      TEXT NOT NULL CHECK (scope IN ('team', 'church')),
  published  BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS manual_tally_events_scope_idx ON manual_tally_events (scope, created_at);

CREATE TABLE IF NOT EXISTS manual_tally_scores (
  event_id   INTEGER NOT NULL REFERENCES manual_tally_events(id) ON DELETE CASCADE,
  team_id    INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  points     NUMERIC(10, 4) NOT NULL DEFAULT 0 CHECK (points >= 0),
  rank_label TEXT NOT NULL DEFAULT '' CHECK (char_length(rank_label) <= 40),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, team_id)
);
CREATE INDEX IF NOT EXISTS manual_tally_scores_team_idx ON manual_tally_scores (team_id);
