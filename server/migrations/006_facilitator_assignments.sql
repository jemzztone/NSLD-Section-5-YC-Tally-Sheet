-- 006_facilitator_assignments.sql
-- Assigns specific competitions and manual tally events to individual facilitators.

CREATE TABLE IF NOT EXISTS facilitator_competitions (
  facilitator_id INTEGER NOT NULL REFERENCES facilitators(id) ON DELETE CASCADE,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  PRIMARY KEY (facilitator_id, competition_id)
);

CREATE TABLE IF NOT EXISTS facilitator_manual_events (
  facilitator_id INTEGER NOT NULL REFERENCES facilitators(id) ON DELETE CASCADE,
  event_id       INTEGER NOT NULL REFERENCES manual_tally_events(id) ON DELETE CASCADE,
  PRIMARY KEY (facilitator_id, event_id)
);
