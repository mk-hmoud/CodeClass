-- A problem's helper-code libraries in one place.
--
-- They were stored in three: assignments.library_id, assignment_problems.library_id
-- and assignment_problem_libraries. Grading used the last one, and the older two
-- (problem first, then assignment) only for a problem without rows there. This
-- moves what still applied into assignment_problem_libraries and drops the two
-- columns. Safe to re-run.
--
-- To go back to a server from before this change, add the columns again, empty;
-- that server reads assignment_problem_libraries first:
--   ALTER TABLE assignments ADD COLUMN library_id INT;
--   ALTER TABLE assignment_problems ADD COLUMN library_id INT;
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'assignments' AND column_name = 'library_id') THEN
    INSERT INTO assignment_problem_libraries (assignment_id, problem_id, library_id, position)
    SELECT ap.assignment_id, ap.problem_id, COALESCE(ap.library_id, a.library_id), 0
      FROM assignment_problems ap
      JOIN assignments a USING (assignment_id)
     WHERE COALESCE(ap.library_id, a.library_id) IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM assignment_problem_libraries l
                        WHERE l.assignment_id = ap.assignment_id AND l.problem_id = ap.problem_id);
  END IF;
END $$;

-- The view's `a.*` names every column, so it has to be made again.
DROP VIEW IF EXISTS assignments_with_status;
ALTER TABLE assignments         DROP COLUMN IF EXISTS library_id;
ALTER TABLE assignment_problems DROP COLUMN IF EXISTS library_id;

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
