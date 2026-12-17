-- Instructor analytics were removed: drop the snapshot tables the statistics
-- services filled. Nothing reads or writes them any more.
DROP TABLE IF EXISTS
  assignment_statistics,
  assignment_score_distribution,
  assignment_attempts_distribution,
  assignment_runtime_distribution,
  assignment_test_case_stats,
  assignment_error_patterns,
  assignment_submission_timeline,
  assignment_submission_trend,
  classroom_statistics,
  classroom_score_distribution,
  classroom_submission_timeline,
  classroom_language_usage,
  classroom_student_improvement;
