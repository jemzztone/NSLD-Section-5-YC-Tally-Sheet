-- 002_general_tally.sql
-- Adds master Teams / Local Churches list, competition scope (team vs church),
-- per-competition configurable rank points, and contestant -> team/church linkage.

CREATE TABLE teams (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  scope      TEXT NOT NULL CHECK (scope IN ('team', 'church')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (scope, name)
);
CREATE INDEX teams_scope_idx ON teams (scope, name);

ALTER TABLE competitions
  ADD COLUMN scope TEXT NOT NULL DEFAULT 'team' CHECK (scope IN ('team', 'church')),
  ADD COLUMN rank_points JSONB NOT NULL DEFAULT '{}';

ALTER TABLE contestants
  ADD COLUMN team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL;
CREATE INDEX contestants_team_idx ON contestants (team_id);
