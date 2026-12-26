-- One attendance session per class, group and day, also for the whole class.
--
-- The old rule treated every session without a group as different from all
-- others, so opening the same day twice at once could make two. Sessions that
-- were doubled that way are merged into the oldest; where both hold a status
-- for a student, the latest one counts. Safe to re-run.
BEGIN;

CREATE TEMP TABLE doubled ON COMMIT DROP AS
SELECT session_id, keep_id FROM (
  SELECT session_id, min(session_id) OVER (PARTITION BY classroom_id, group_id, session_date) AS keep_id FROM lab_sessions
) s WHERE session_id <> keep_id;

INSERT INTO lab_attendance (session_id, student_id, status, marked_at)
SELECT DISTINCT ON (d.keep_id, a.student_id) d.keep_id, a.student_id, a.status, a.marked_at
  FROM lab_attendance a JOIN doubled d USING (session_id)
 ORDER BY d.keep_id, a.student_id, a.marked_at DESC
ON CONFLICT (session_id, student_id) DO UPDATE
  SET status = EXCLUDED.status, marked_at = EXCLUDED.marked_at
  WHERE lab_attendance.marked_at < EXCLUDED.marked_at;

DELETE FROM lab_sessions WHERE session_id IN (SELECT session_id FROM doubled);

ALTER TABLE lab_sessions DROP CONSTRAINT IF EXISTS lab_sessions_classroom_id_group_id_session_date_key;
ALTER TABLE lab_sessions ADD CONSTRAINT lab_sessions_classroom_id_group_id_session_date_key
  UNIQUE NULLS NOT DISTINCT (classroom_id, group_id, session_date);

COMMIT;
