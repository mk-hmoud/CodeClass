import pool from '../../src/config/db';

let seq = 0;
const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const one = async <T = any>(sql: string, params: unknown[] = []): Promise<T> => (await pool.query(sql, params)).rows[0];

export const createUser = async (role: 'instructor' | 'student') => {
  const user = await one(
    `INSERT INTO users (password_hash, first_name, last_name, email) VALUES ('x', 'Test', $1, $2) RETURNING user_id`,
    [role, `${role}-${uid()}@test.local`]
  );
  const table = role === 'instructor' ? 'instructors' : 'students';
  const idCol = role === 'instructor' ? 'instructor_id' : 'student_id';
  const row = await one(`INSERT INTO ${table} (user_id) VALUES ($1) RETURNING ${idCol} AS id`, [user.user_id]);
  return { userId: user.user_id as number, roleId: row.id as number };
};

export const createAdmin = async () => {
  const user = await one(
    `INSERT INTO users (password_hash, first_name, email) VALUES ('x', 'Admin', $1) RETURNING user_id`,
    [`admin-${uid()}@test.local`]
  );
  const role = await one(
    `INSERT INTO roles (role_name) VALUES ('admin') ON CONFLICT (role_name) DO UPDATE SET role_name = 'admin' RETURNING role_id`
  );
  await pool.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`, [user.user_id, role.role_id]);
  return { userId: user.user_id as number, roleId: role.role_id as number };
};

export const languageId = async (name: string): Promise<number> =>
  (await one(`SELECT language_id FROM languages WHERE name = $1`, [name])).language_id;

export interface AssignmentFixture {
  instructor: { userId: number; roleId: number };
  student: { userId: number; roleId: number };
  classroomId: number;
  assignmentId: number;
  problemId: number;
  testCaseIds: number[];
}

/**
 * An instructor, an enrolled student, and a published assignment with one
 * problem worth `points`, holding the given public/private test cases.
 */
export const createAssignment = async (opts: {
  points?: number;
  gradingMethod?: 'Automatic' | 'Manual' | 'Hybrid';
  maxSubmissions?: number | null;
  tests?: { isPublic: boolean }[];
} = {}): Promise<AssignmentFixture> => {
  const instructor = await createUser('instructor');
  const student = await createUser('student');
  const classroom = await one(
    `INSERT INTO classrooms (instructor_id, classroom_name, classroom_code) VALUES ($1, 'Test', $2) RETURNING classroom_id`,
    [instructor.roleId, `C${uid()}`]
  );
  await pool.query(`INSERT INTO classroom_enrollments (classroom_id, student_id) VALUES ($1, $2)`, [
    classroom.classroom_id,
    student.roleId,
  ]);
  const problem = await one(
    `INSERT INTO problems (instructor_id, title, description) VALUES ($1, 'P', 'd') RETURNING problem_id`,
    [instructor.roleId]
  );
  const testCaseIds: number[] = [];
  for (const [i, t] of (opts.tests ?? [{ isPublic: true }, { isPublic: true }, { isPublic: false }]).entries()) {
    const tc = await one(
      `INSERT INTO problem_test_cases (problem_id, input, expected_output, is_public) VALUES ($1, $2, $3, $4) RETURNING test_case_id`,
      [problem.problem_id, `in${i}`, `out${i}`, t.isPublic]
    );
    testCaseIds.push(tc.test_case_id);
  }
  const assignment = await one(
    `INSERT INTO assignments (classroom_id, title, points, grading_method, max_submissions, publish_date, due_date)
     VALUES ($1, 'A', $2, $3, $4, now() - interval '1 day', now() + interval '1 day') RETURNING assignment_id`,
    [classroom.classroom_id, opts.points ?? 10, opts.gradingMethod ?? 'Automatic', opts.maxSubmissions ?? null]
  );
  await pool.query(`INSERT INTO assignment_problems (assignment_id, problem_id, points, position) VALUES ($1, $2, $3, 0)`, [
    assignment.assignment_id,
    problem.problem_id,
    opts.points ?? 10,
  ]);
  return {
    instructor,
    student,
    classroomId: classroom.classroom_id,
    assignmentId: assignment.assignment_id,
    problemId: problem.problem_id,
    testCaseIds,
  };
};

/** A judge verdict as the runners produce it, one entry per test case. */
export const verdictFor = (testCaseIds: number[], passed: boolean[], isPublic: boolean[]) =>
  JSON.stringify({
    status: 'completed',
    testResults: testCaseIds.map((id, i) => ({
      testCaseId: id,
      status: passed[i] ? 'passed' : 'failed',
      isPublic: isPublic[i],
      executionTime: 10,
      actual: 'x',
    })),
  });

export { one };
