-- Problem collections: named, per-instructor groups a problem can belong to
-- (many-to-many), for organizing a growing problem library. Deleting a
-- collection drops its memberships only; deleting a problem drops its
-- memberships. A problem with no rows in _items is "Uncategorized".
-- Additive and safe to re-run.
BEGIN;

CREATE TABLE IF NOT EXISTS problem_collections (
  collection_id SERIAL PRIMARY KEY,
  instructor_id INT NOT NULL REFERENCES instructors(instructor_id) ON DELETE CASCADE,
  name          VARCHAR(255) NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (instructor_id, name)
);

CREATE TABLE IF NOT EXISTS problem_collection_items (
  collection_id INT NOT NULL REFERENCES problem_collections(collection_id) ON DELETE CASCADE,
  problem_id    INT NOT NULL REFERENCES problems(problem_id) ON DELETE CASCADE,
  PRIMARY KEY (collection_id, problem_id)
);

CREATE INDEX IF NOT EXISTS idx_pci_problem ON problem_collection_items(problem_id);

COMMIT;
