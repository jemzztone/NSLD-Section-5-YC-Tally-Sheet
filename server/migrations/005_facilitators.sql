-- 005_facilitators.sql
-- Adds Facilitator accounts for managing Manual Tally / Games, Contestants, and Teams / Local Churches.

CREATE TABLE IF NOT EXISTS facilitators (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE CHECK (char_length(username) BETWEEN 3 AND 60),
  name          TEXT NOT NULL DEFAULT '' CHECK (char_length(name) <= 120),
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
