/**
 * The test cases of problems as an assignment uses them, for use in a FROM or
 * JOIN LATERAL. `group` is SQL for the assignment's lab group (NULL::int for
 * none). Values come from the group's own variant first, then from the linked
 * schema library, then from the test case itself.
 */
export const resolvedTestCasesSql = (group: string) => `(
  SELECT tc.test_case_id, tc.problem_id, tc.is_public, tc.stdin, tc.env, tc.compare,
         COALESCE(gto.input, sl.setup_sql, tc.input)       AS input,
         COALESCE(gto.expected_output, tc.expected_output) AS expected_output
    FROM problem_test_cases tc
    LEFT JOIN group_test_case_overrides gto
      ON gto.test_case_id = tc.test_case_id AND gto.group_id = ${group}
    LEFT JOIN schema_libraries sl ON sl.schema_library_id = tc.schema_library_id
)`;
