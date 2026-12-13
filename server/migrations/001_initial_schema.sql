-- 001_initial_schema.sql
-- NSLD Section 5 – Youth Conference Tally Sheet

CREATE TABLE admins (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE CHECK (char_length(username) BETWEEN 3 AND 60),
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE competitions (
  id                 SERIAL PRIMARY KEY,
  name               TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  description        TEXT NOT NULL DEFAULT '',
  category           TEXT NOT NULL DEFAULT '',
  entry_type         TEXT NOT NULL DEFAULT 'individual' CHECK (entry_type IN ('individual', 'group')),
  judge_count        INTEGER NOT NULL DEFAULT 0 CHECK (judge_count BETWEEN 0 AND 50),
  formula            TEXT NOT NULL DEFAULT '',
  formula_mode       TEXT NOT NULL DEFAULT 'builder' CHECK (formula_mode IN ('builder', 'manual')),
  ranking_order      TEXT NOT NULL DEFAULT 'desc' CHECK (ranking_order IN ('desc', 'asc')),
  tie_break_mode     TEXT NOT NULL DEFAULT 'shared' CHECK (tie_break_mode IN ('shared', 'criteria')),
  tie_break_criteria INTEGER[] NOT NULL DEFAULT '{}',
  decimal_places     INTEGER NOT NULL DEFAULT 2 CHECK (decimal_places BETWEEN 0 AND 4),
  status             TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'finalized', 'published')),
  config_locked      BOOLEAN NOT NULL DEFAULT false,
  config_version     INTEGER NOT NULL DEFAULT 1,
  -- Criterion codes (C1, C2, …) are never reused so a formula cannot silently point to a new criterion.
  next_criterion_number INTEGER NOT NULL DEFAULT 1,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE criteria (
  id             SERIAL PRIMARY KEY,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  code           TEXT NOT NULL CHECK (code ~ '^C[0-9]+$'),
  name           TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description    TEXT NOT NULL DEFAULT '',
  max_score      NUMERIC(10, 4) NOT NULL CHECK (max_score > 0),
  weight         NUMERIC(7, 4) CHECK (weight IS NULL OR (weight >= 0 AND weight <= 100)),
  position       INTEGER NOT NULL DEFAULT 0,
  UNIQUE (competition_id, code)
);
CREATE INDEX criteria_competition_idx ON criteria (competition_id, position);

CREATE TABLE judges (
  id               SERIAL PRIMARY KEY,
  competition_id   INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  judge_number     INTEGER NOT NULL CHECK (judge_number >= 1),
  name             TEXT NOT NULL DEFAULT '',
  access_code_hash TEXT UNIQUE,
  submitted_at     TIMESTAMPTZ,
  UNIQUE (competition_id, judge_number)
);

CREATE TABLE contestants (
  id             SERIAL PRIMARY KEY,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  name           TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  affiliation    TEXT NOT NULL DEFAULT '',
  position       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX contestants_competition_idx ON contestants (competition_id, position);

CREATE TABLE scores (
  id            SERIAL PRIMARY KEY,
  judge_id      INTEGER NOT NULL REFERENCES judges(id) ON DELETE CASCADE,
  contestant_id INTEGER NOT NULL REFERENCES contestants(id) ON DELETE CASCADE,
  criterion_id  INTEGER NOT NULL REFERENCES criteria(id) ON DELETE CASCADE,
  value         NUMERIC(10, 4) NOT NULL CHECK (value >= 0),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (judge_id, contestant_id, criterion_id)
);

CREATE TABLE result_snapshots (
  id             SERIAL PRIMARY KEY,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  config_version INTEGER NOT NULL,
  data           JSONB NOT NULL,
  finalized_by   TEXT NOT NULL,
  finalized_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  active         BOOLEAN NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX result_snapshots_one_active ON result_snapshots (competition_id) WHERE active;

CREATE TABLE audit_log (
  id             SERIAL PRIMARY KEY,
  competition_id INTEGER REFERENCES competitions(id) ON DELETE CASCADE,
  actor          TEXT NOT NULL,
  action         TEXT NOT NULL,
  details        JSONB NOT NULL DEFAULT '{}',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_competition_idx ON audit_log (competition_id, created_at DESC);
