-- Assignments that students can only work on in the labs.
--
-- The addresses of the labs and whether the limit is on belong to the whole
-- site. Until it is on, visits are only recorded: lab_visits says from which
-- addresses students open such assignments. Safe to re-run.
BEGIN;

ALTER TABLE assignments ADD COLUMN IF NOT EXISTS labs_only BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE system_settings
  ADD COLUMN IF NOT EXISTS lab_networks TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS lab_limit_enforced BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS lab_visits (
  student_id INT NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
  address    TEXT NOT NULL,
  last_seen  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id, address)
);

-- a.* is fixed when a view is made, so the new column needs a new view.
DROP VIEW IF EXISTS assignments_with_status;
CREATE VIEW assignments_with_status AS
SELECT
  a.*,

  CASE
    WHEN a.publish_date IS NOT NULL
      AND a.publish_date >  NOW()           THEN 'not_published'
    WHEN a.due_date     IS NOT NULL
      AND a.due_date     <  NOW()           THEN 'expired'
    ELSE 'active'
  END AS status

FROM assignments a;

COMMIT;
