-- Raised whenever an account's password changes; tokens carrying an older value
-- are refused, so a reset really ends every existing session.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0;

-- The instructor whose roster import created this account. Only they (or an
-- admin) may re-issue its password. NULL for every account made another way.
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by_instructor_id INT
  REFERENCES instructors(instructor_id) ON DELETE SET NULL;
