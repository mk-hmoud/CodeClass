-- Image assets for rich problem descriptions. Stored in Postgres (no object
-- store in this stack) and served from the API by unguessable id, since <img>
-- tags can't carry the localStorage JWT. Upload is instructor-gated; GET is a
-- public capability URL. Additive and safe to re-run.
BEGIN;

CREATE TABLE IF NOT EXISTS problem_assets (
  asset_id      TEXT PRIMARY KEY,
  instructor_id INT REFERENCES instructors(instructor_id) ON DELETE SET NULL,
  content_type  TEXT NOT NULL,
  byte_size     INT  NOT NULL,
  bytes         BYTEA NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

COMMIT;
