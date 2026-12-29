CREATE TYPE grading_method_enum AS ENUM (
  'Manual',
  'Automatic',
  'Hybrid'
);

CREATE TYPE grading_status_enum AS ENUM (
  'pending',
  'system graded',
  'graded'
);

CREATE TYPE grade_release_mode_enum AS ENUM (
  'immediate',
  'on_deadline',
  'manual'
);

CREATE TYPE attendance_status_enum AS ENUM (
  'present',
  'absent',
  'excused'
);

CREATE TYPE problem_output_type_enum AS ENUM (
  'text',
  'image'
);

-- Single-row settings table (id is always 1): maintenance mode, and the
-- addresses of the labs (single ones or ranges such as 10.1.0.0/24) with whether
-- labs-only assignments really refuse everyone else.
CREATE TABLE system_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  lab_networks TEXT[] NOT NULL DEFAULT '{}',
  lab_limit_enforced BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO system_settings (id, maintenance_mode) VALUES (1, FALSE);

CREATE TABLE languages (
  language_id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  version VARCHAR(50),
  UNIQUE (name)
);

CREATE TABLE users (
  user_id SERIAL PRIMARY KEY,

  password_hash TEXT NOT NULL,
  -- Set whenever someone other than the account holder chose the password:
  -- bulk import, an admin password reset, or admin user creation. Cleared the
  -- first time the holder sets their own. Carried in the JWT so the middleware
  -- can gate requests without a lookup per request.
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  -- Raised whenever the password changes; tokens with an older value are refused.
  token_version INT NOT NULL DEFAULT 0,
  first_name VARCHAR(255),
  last_name VARCHAR(255),
  email VARCHAR(255) UNIQUE,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE roles (
  role_id SERIAL PRIMARY KEY,
  role_name VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE user_roles (
  user_id INT NOT NULL,
  role_id INT NOT NULL,
  PRIMARY KEY (user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES roles(role_id) ON DELETE CASCADE
);

CREATE TABLE instructors (
  instructor_id SERIAL PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- The instructor whose roster import created the account; only they (or an
-- admin) may re-issue its password. Added here because the tables refer to
-- each other.
ALTER TABLE users ADD COLUMN created_by_instructor_id INT
  REFERENCES instructors(instructor_id) ON DELETE SET NULL;

CREATE TABLE students (
  student_id SERIAL PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- From which addresses students opened labs-only assignments, kept 90 days.
CREATE TABLE lab_visits (
  student_id INT NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
  address    TEXT NOT NULL,
  last_seen  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id, address)
);

CREATE TABLE classrooms (
  classroom_id SERIAL PRIMARY KEY,
  instructor_id INT NOT NULL,
  classroom_name VARCHAR(255) NOT NULL,
  classroom_code VARCHAR(50) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  CONSTRAINT fk_instructor FOREIGN KEY (instructor_id) REFERENCES instructors(instructor_id) ON DELETE CASCADE
);


CREATE TABLE classroom_enrollments (
  enrollment_id SERIAL PRIMARY KEY,
  classroom_id INT NOT NULL,
  student_id INT NOT NULL,
  enrollment_date TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (classroom_id) REFERENCES classrooms(classroom_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
  UNIQUE (classroom_id, student_id)
);

CREATE TABLE problems (
  problem_id SERIAL PRIMARY KEY,
  instructor_id INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  prerequisites TEXT,
  learning_outcomes TEXT,
  tags TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (instructor_id) REFERENCES instructors(instructor_id) ON DELETE CASCADE
);

CREATE TABLE assignments (
  assignment_id SERIAL PRIMARY KEY,
  classroom_id INT NOT NULL,
  title VARCHAR(255),
  description TEXT,
  points INT,
  grading_method grading_method_enum NOT NULL,
  max_submissions INT,
  assigned_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  publish_date TIMESTAMPTZ,
  due_date TIMESTAMPTZ,
  grade_release_mode grade_release_mode_enum NOT NULL DEFAULT 'immediate',
  grades_released_at TIMESTAMPTZ,
  -- Students can only open, run and submit it in the labs.
  labs_only BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (classroom_id) REFERENCES classrooms(classroom_id) ON DELETE CASCADE
);

CREATE TABLE problem_test_cases (
  test_case_id SERIAL PRIMARY KEY,
  problem_id INT NOT NULL,
  input TEXT,
  expected_output TEXT NOT NULL,
  is_public BOOLEAN DEFAULT FALSE,
  FOREIGN KEY (problem_id) REFERENCES problems(problem_id) ON DELETE CASCADE
);

CREATE TABLE assignment_languages_pairs (
  pair_id SERIAL PRIMARY KEY,
  assignment_id INT NOT NULL,
  -- Starter code is per-(assignment, problem): a multi-problem assignment has
  -- its own initial code per problem. Nullable for legacy single-problem rows.
  problem_id INT REFERENCES problems(problem_id) ON DELETE CASCADE,
  language_id INT NOT NULL,
  initial_code TEXT,
  FOREIGN KEY (assignment_id) REFERENCES assignments(assignment_id) ON DELETE CASCADE,
  FOREIGN KEY (language_id) REFERENCES languages(language_id) ON DELETE CASCADE,
  UNIQUE (assignment_id, problem_id, language_id)
);

-- An assignment is an ordered SET of problems (one row = one problem in it).
-- points/position are per-problem, per-assignment. Single-problem assignments
-- have exactly one row here.
CREATE TABLE assignment_problems (
  assignment_id INT NOT NULL REFERENCES assignments(assignment_id) ON DELETE CASCADE,
  problem_id    INT NOT NULL REFERENCES problems(problem_id)       ON DELETE CASCADE,
  points        INT NOT NULL DEFAULT 100,
  position      INT NOT NULL DEFAULT 0,
  PRIMARY KEY (assignment_id, problem_id)
);
CREATE INDEX idx_assignment_problems_assignment ON assignment_problems(assignment_id);

CREATE TABLE libraries (
  library_id SERIAL PRIMARY KEY,
  instructor_id INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (instructor_id) REFERENCES instructors(instructor_id) ON DELETE CASCADE
);

CREATE TABLE library_files (
  library_file_id SERIAL PRIMARY KEY,
  library_id INT NOT NULL,
  language_id INT NOT NULL,
  content TEXT NOT NULL,
  FOREIGN KEY (library_id) REFERENCES libraries(library_id) ON DELETE CASCADE,
  FOREIGN KEY (language_id) REFERENCES languages(language_id) ON DELETE CASCADE,
  UNIQUE (library_id, language_id)
);

-- The helper-code libraries of a problem within an assignment, joined in
-- `position` order when grading.
CREATE TABLE assignment_problem_libraries (
  assignment_id INT NOT NULL,
  problem_id    INT NOT NULL,
  library_id    INT NOT NULL REFERENCES libraries(library_id) ON DELETE CASCADE,
  position      INT NOT NULL DEFAULT 0,
  PRIMARY KEY (assignment_id, problem_id, library_id),
  FOREIGN KEY (assignment_id, problem_id)
    REFERENCES assignment_problems(assignment_id, problem_id) ON DELETE CASCADE
);

CREATE TABLE schema_libraries (
  schema_library_id SERIAL PRIMARY KEY,
  instructor_id INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  setup_sql TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (instructor_id) REFERENCES instructors(instructor_id) ON DELETE CASCADE,
  UNIQUE (instructor_id, name)
);

-- A SQL problem's test case either writes its own setup SQL inline (input)
-- or points at a reusable schema_libraries row. Per test case, since setup data
-- (unlike library code) varies between the test cases of one problem.
ALTER TABLE problem_test_cases
  ADD COLUMN schema_library_id INT REFERENCES schema_libraries(schema_library_id) ON DELETE SET NULL;

CREATE TABLE lab_groups (
  group_id SERIAL PRIMARY KEY,
  classroom_id INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  day_of_week SMALLINT,
  start_time TIME,
  end_time TIME,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (classroom_id) REFERENCES classrooms(classroom_id) ON DELETE CASCADE
);

CREATE TABLE lab_group_enrollments (
  enrollment_id SERIAL PRIMARY KEY,
  group_id INT NOT NULL,
  classroom_id INT NOT NULL,
  student_id INT NOT NULL,
  FOREIGN KEY (group_id) REFERENCES lab_groups(group_id) ON DELETE CASCADE,
  FOREIGN KEY (classroom_id) REFERENCES classrooms(classroom_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
  UNIQUE (classroom_id, student_id)
);

CREATE TABLE lab_sessions (
  session_id SERIAL PRIMARY KEY,
  classroom_id INT NOT NULL,
  group_id INT,
  session_date DATE NOT NULL,
  start_time TIME,
  end_time TIME,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (classroom_id) REFERENCES classrooms(classroom_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES lab_groups(group_id) ON DELETE CASCADE,
  -- A session without a group is for the whole class: also one per day.
  UNIQUE NULLS NOT DISTINCT (classroom_id, group_id, session_date)
);

CREATE TABLE lab_attendance (
  attendance_id SERIAL PRIMARY KEY,
  session_id INT NOT NULL,
  student_id INT NOT NULL,
  status attendance_status_enum NOT NULL DEFAULT 'absent',
  marked_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES lab_sessions(session_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
  UNIQUE (session_id, student_id)
);

ALTER TABLE assignments
  ADD COLUMN group_id INT REFERENCES lab_groups(group_id) ON DELETE SET NULL;

-- An assignment holds an ordered SET of problems (assignment_problems); there is
-- no "primary problem" column and no uniqueness on (classroom, problem). The
-- primary problem is simply the first assignment_problems row by position, and a
-- problem may appear in any number of assignments in the same classroom.

CREATE TABLE group_test_case_overrides (
  override_id SERIAL PRIMARY KEY,
  test_case_id INT NOT NULL,
  group_id INT NOT NULL,
  input TEXT,
  expected_output TEXT,
  FOREIGN KEY (test_case_id) REFERENCES problem_test_cases(test_case_id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES lab_groups(group_id) ON DELETE CASCADE,
  UNIQUE (test_case_id, group_id)
);

-- Image-output problems (e.g. Computer Graphics assignments): the judge captures
-- a produced PNG instead of diffing stdout, and there's nothing to compare against,
-- so expected_output has to become optional.
ALTER TABLE problems ADD COLUMN output_type problem_output_type_enum NOT NULL DEFAULT 'text';
ALTER TABLE problem_test_cases ALTER COLUMN expected_output DROP NOT NULL;

CREATE TABLE submissions (
  submission_id   SERIAL PRIMARY KEY,
  student_id      INT NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
  assignment_id   INT NOT NULL REFERENCES assignments(assignment_id) ON DELETE CASCADE,
  -- Which problem within the assignment this submission is for. Nullable only
  -- for legacy single-problem rows written before multi-problem support.
  problem_id      INT REFERENCES problems(problem_id) ON DELETE CASCADE,
  language_id     INT NOT NULL REFERENCES languages(language_id) ON DELETE CASCADE,
  code            TEXT NOT NULL,
  submitted_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  --is_main         BOOLEAN NOT NULL DEFAULT TRUE
  passed_tests    INT,
  total_tests     INT,
  grading_status grading_status_enum NOT NULL DEFAULT 'pending',
  auto_score NUMERIC(9,2), -- system score
  manual_score NUMERIC(9,2), -- instructor score
  final_score NUMERIC(9,2),
  feedback TEXT,
  -- Why a row with status 'error' was not graded, and what to tell the student.
  error_kind      VARCHAR(20) CHECK (error_kind IN ('compile_error','system_error')),
  error_message   TEXT,
  status          VARCHAR(20) NOT NULL
    CHECK (status IN ('queued','running','completed','error'))
    DEFAULT 'queued'
);

-- A resubmission sits beside the graded submission until it is graded itself.
-- This is the one that counts: the newest graded one, else the newest of any
-- kind. Read submissions through it everywhere except by submission_id.
CREATE VIEW current_submissions AS
SELECT DISTINCT ON (student_id, assignment_id, problem_id) *
  FROM submissions
 ORDER BY student_id, assignment_id, problem_id, (status = 'completed') DESC, submission_id DESC;

CREATE INDEX idx_submissions_status ON submissions(status);
CREATE INDEX idx_submissions_student_assignment ON submissions(assignment_id, student_id, submitted_at DESC);
CREATE INDEX idx_submissions_student_assignment_problem ON submissions(assignment_id, student_id, problem_id, submitted_at DESC);

CREATE TABLE submission_results (
  submission_id     INT NOT NULL REFERENCES submissions(submission_id) ON DELETE CASCADE,
  test_case_id      INT NOT NULL REFERENCES problem_test_cases(test_case_id) ON DELETE CASCADE,
  passed            BOOLEAN NOT NULL,
  actual_output     TEXT,
  execution_time_ms INT,
  memory_usage_kb   INT,
  error_message     TEXT,
  PRIMARY KEY (submission_id, test_case_id)
);

CREATE TABLE submission_attempts (
  attempt_id SERIAL PRIMARY KEY,
  student_id INT NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
  assignment_id INT NOT NULL REFERENCES assignments(assignment_id) ON DELETE CASCADE,
  -- The submission this attempt was recorded for. ON DELETE SET NULL because
  -- submissions are delete-and-replaced on resubmit but attempts must persist
  -- (they are what the per-assignment limit counts). Lets a compile error
  -- un-count its own attempt by submission_id.
  submission_id INT REFERENCES submissions(submission_id) ON DELETE SET NULL,
  -- The problem the attempt was for: the attempt budget is counted per problem.
  -- Nullable for legacy single-problem rows.
  problem_id INT REFERENCES problems(problem_id) ON DELETE CASCADE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (student_id, assignment_id, submitted_at)
);

CREATE INDEX idx_submission_attempts ON submission_attempts(student_id, assignment_id);
CREATE INDEX idx_submission_attempts_problem ON submission_attempts(student_id, assignment_id, problem_id);

-- CREATE OR REPLACE VIEW can only append new output columns at the very end;
-- a.* means any ALTER TABLE ADD COLUMN on assignments lands *before* the
-- manually-appended `status` column below, which CREATE OR REPLACE rejects
-- as a rename. Drop and recreate instead so future assignments columns
-- don't silently fail to propagate into this view.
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


CREATE TABLE quizzes (
  quiz_id SERIAL PRIMARY KEY,
  classroom_id INT NOT NULL REFERENCES classrooms(classroom_id) ON DELETE CASCADE,
  instructor_id INT NOT NULL REFERENCES instructors(instructor_id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  time_limit_minutes INT, 
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  shuffle_problems BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE quiz_problems (
  quiz_problem_id SERIAL PRIMARY KEY,
  quiz_id INT NOT NULL REFERENCES quizzes(quiz_id) ON DELETE CASCADE,
  problem_id INT NOT NULL REFERENCES problems(problem_id) ON DELETE CASCADE,
  points INT NOT NULL DEFAULT 10,
  problem_order INT NOT NULL,
  UNIQUE (quiz_id, problem_id)
);

CREATE TABLE quiz_sessions (
  session_id SERIAL PRIMARY KEY,
  quiz_id INT NOT NULL REFERENCES quizzes(quiz_id) ON DELETE CASCADE,
  student_id INT NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  end_time TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'graded')),
  final_score NUMERIC(5,2),
  UNIQUE (quiz_id, student_id)
);

CREATE TABLE quiz_submissions (
  submission_id SERIAL PRIMARY KEY,
  session_id INT NOT NULL REFERENCES quiz_sessions(session_id) ON DELETE CASCADE,
  quiz_problem_id INT NOT NULL REFERENCES quiz_problems(quiz_problem_id) ON DELETE CASCADE,
  language_id INT NOT NULL REFERENCES languages(language_id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status VARCHAR(20) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','error')),
  passed_tests INT,
  total_tests INT,
  auto_score NUMERIC(5,2)
);

CREATE TABLE quiz_submission_results (
  submission_id INT NOT NULL REFERENCES quiz_submissions(submission_id) ON DELETE CASCADE,
  test_case_id INT NOT NULL REFERENCES problem_test_cases(test_case_id) ON DELETE CASCADE,
  passed BOOLEAN NOT NULL,
  actual_output TEXT,
  execution_time_ms INT,
  memory_usage_kb INT,
  error_message TEXT,
  PRIMARY KEY (submission_id, test_case_id)
);

--ALTER TABLE assignments
--ADD COLUMN results_published BOOLEAN NOT NULL DEFAULT FALSE;

-- Seed languages (must match judge docker image names)
INSERT INTO languages (name, version) VALUES
  ('python',     '3.11'),
  ('c',          'GCC 12'),
  ('cpp',        'GCC 12'),
  ('javascript', 'Node 20'),
  ('typescript', 'Node 20 / ts-node'),
  ('sql',        'SQLite 3')
ON CONFLICT DO NOTHING;
-- ============================================================================
-- Systems-programming problems (Milestone A). See the migration
-- 2026-10-26_systems_problems.sql for rationale. Placed at the end because
-- submission_files references submissions, created above.
-- ============================================================================
CREATE TYPE problem_runtime_enum   AS ENUM ('standard','systems');
CREATE TYPE problem_file_role_enum AS ENUM ('template','readonly','hidden');
CREATE TYPE test_compare_enum      AS ENUM ('exact','unordered','regex');

ALTER TABLE problems
  ADD COLUMN runtime       problem_runtime_enum NOT NULL DEFAULT 'standard',
  ADD COLUMN build_command TEXT,
  ADD COLUMN entrypoint    TEXT;

CREATE TABLE problem_files (
  file_id    SERIAL PRIMARY KEY,
  problem_id INT NOT NULL REFERENCES problems(problem_id) ON DELETE CASCADE,
  path       TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  role       problem_file_role_enum NOT NULL DEFAULT 'template',
  UNIQUE (problem_id, path)
);
CREATE INDEX idx_problem_files_problem ON problem_files(problem_id);

ALTER TABLE problem_test_cases
  ADD COLUMN stdin           TEXT,
  ADD COLUMN env             JSONB,
  ADD COLUMN compare         test_compare_enum NOT NULL DEFAULT 'exact',
  -- Optional signal to deliver mid-run (e.g. 'SIGINT') for signal-handling
  -- problems, and how long to wait before sending it.
  ADD COLUMN signal          TEXT,
  ADD COLUMN signal_after_ms INT;

CREATE TABLE submission_files (
  submission_id INT NOT NULL REFERENCES submissions(submission_id) ON DELETE CASCADE,
  path          TEXT NOT NULL,
  content       TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (submission_id, path)
);

-- Problem collections: named, per-instructor groups a problem can belong to
-- (many-to-many), for organizing the problem library. See migration
-- 2026-12-02_problem_collections.sql.
CREATE TABLE problem_collections (
  collection_id SERIAL PRIMARY KEY,
  instructor_id INT NOT NULL REFERENCES instructors(instructor_id) ON DELETE CASCADE,
  name          VARCHAR(255) NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (instructor_id, name)
);

CREATE TABLE problem_collection_items (
  collection_id INT NOT NULL REFERENCES problem_collections(collection_id) ON DELETE CASCADE,
  problem_id    INT NOT NULL REFERENCES problems(problem_id) ON DELETE CASCADE,
  PRIMARY KEY (collection_id, problem_id)
);
CREATE INDEX idx_pci_problem ON problem_collection_items(problem_id);

-- Image assets for rich (Markdown) problem descriptions. Stored in Postgres and
-- served from the API by unguessable id. See migration 2026-12-06_problem_assets.sql.
CREATE TABLE problem_assets (
  asset_id      TEXT PRIMARY KEY,
  instructor_id INT REFERENCES instructors(instructor_id) ON DELETE SET NULL,
  content_type  TEXT NOT NULL,
  byte_size     INT  NOT NULL,
  bytes         BYTEA NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
