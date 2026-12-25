import { AssignmentCreationData } from "../types";

const GRADING_METHODS = ["Automatic", "Manual", "Hybrid"];
const RELEASE_MODES = ["immediate", "on_deadline", "manual"];
export const MAX_POINTS = 100000;

const isPoints = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_POINTS;
const isDate = (v: unknown): boolean => !Number.isNaN(new Date(v as string).getTime());

/** What is wrong with a new assignment, in words for the instructor, or null. */
export const assignmentProblem = (data: AssignmentCreationData): string | null => {
  if (!GRADING_METHODS.includes(data?.grading_method as string)) return "Choose a grading method.";
  if (data.grade_release_mode && !RELEASE_MODES.includes(data.grade_release_mode)) return "Choose when grades are released.";
  if (data.points != null && !isPoints(data.points)) return `Points must be a whole number from 0 to ${MAX_POINTS}.`;
  if ((data.problems ?? []).some((p) => p.points != null && !isPoints(p.points))) {
    return `Each problem's points must be a whole number from 0 to ${MAX_POINTS}.`;
  }
  if (data.max_submissions != null && !(Number.isInteger(data.max_submissions) && data.max_submissions > 0)) {
    return "The submission limit must be a whole number above 0.";
  }
  if (data.publish_date && !isDate(data.publish_date)) return "The publish date is not a valid date.";
  if (data.due_date && !isDate(data.due_date)) return "The due date is not a valid date.";
  return null;
};
