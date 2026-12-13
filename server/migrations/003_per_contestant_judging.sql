-- 003_per_contestant_judging.sql
-- Tracks per-contestant score submissions by each judge so contestants can be
-- scored and locked one at a time (preventing side-by-side bias).

CREATE TABLE judge_contestant_submissions (
  judge_id      INTEGER NOT NULL REFERENCES judges(id) ON DELETE CASCADE,
  contestant_id INTEGER NOT NULL REFERENCES contestants(id) ON DELETE CASCADE,
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (judge_id, contestant_id)
);
