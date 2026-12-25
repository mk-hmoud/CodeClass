-- A resubmission no longer deletes the graded submission before it is graded
-- itself, so a student can briefly have two rows for one problem. This view is
-- the one that counts: the newest graded one, else the newest of any kind.
-- Read submissions through it everywhere except by submission_id.
DROP VIEW IF EXISTS current_submissions;

-- Why a submission with status 'error' was not graded, and what to tell the
-- student. NULL on rows from before these columns existed.
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS error_kind VARCHAR(20)
  CHECK (error_kind IN ('compile_error','system_error'));
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS error_message TEXT;

-- NUMERIC(5,2) stopped at 999.99, so a problem worth more could not be graded.
ALTER TABLE submissions
  ALTER COLUMN auto_score   TYPE NUMERIC(9,2),
  ALTER COLUMN manual_score TYPE NUMERIC(9,2),
  ALTER COLUMN final_score  TYPE NUMERIC(9,2);

CREATE VIEW current_submissions AS
SELECT DISTINCT ON (student_id, assignment_id, problem_id) *
  FROM submissions
 ORDER BY student_id, assignment_id, problem_id, (status = 'completed') DESC, submission_id DESC;
