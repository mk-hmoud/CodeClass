import { Request, RequestHandler } from 'express';
import logger from '../config/logger';
import { getAssignmentOwnerInstructorId } from '../models/AssignmentModel';
import { getLabSessionOwnerInstructorId } from '../models/AttendanceModel';
import { getClassroomInstructorId, getGroupOwnerInstructorId } from '../models/GroupModel';
import { getLibraryOwnerInstructorId } from '../models/LibraryModel';
import { getProblemOwnerInstructorId } from '../models/ProblemModel';
import { getQuizInstructorId } from '../models/QuizSessionModel';
import { getSchemaLibraryOwnerInstructorId } from '../models/SchemaLibraryModel';
import { getSubmissionOwnerInstructorId } from '../models/SubmissionModel';
import { badRequest, forbidden, notFound } from '../utils/errors';

const MAX_ID = 2147483647; // Postgres INT

/** The id in a URL or body, or a 400 when it cannot be one. */
export const parseId = (value: unknown, resource: string): number => {
  const id = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || id > MAX_ID) throw badRequest(`Invalid ${resource} ID`);
  return id;
};

/** Finds the instructor something belongs to; null when it does not exist. */
const OWNER_OF = {
  assignment: getAssignmentOwnerInstructorId,
  classroom: getClassroomInstructorId,
  group: getGroupOwnerInstructorId,
  'lab session': getLabSessionOwnerInstructorId,
  library: getLibraryOwnerInstructorId,
  problem: getProblemOwnerInstructorId,
  quiz: getQuizInstructorId,
  'schema library': getSchemaLibraryOwnerInstructorId,
  submission: getSubmissionOwnerInstructorId,
} satisfies Record<string, (id: number) => Promise<number | null>>;

type Resource = keyof typeof OWNER_OF;

/**
 * Returns the id if the signed-in user is the instructor who owns it, or an
 * admin. Someone else's resource and one that does not exist look the same: 404.
 */
export const assertOwner = async (req: Request, resource: Resource, value: unknown): Promise<number> => {
  const user = req.user!;
  if (user.role !== 'instructor' && user.role !== 'admin') throw forbidden('Forbidden: insufficient permissions');
  const id = parseId(value, resource);
  const ownerId = await OWNER_OF[resource](id);
  if (ownerId === null || (user.role !== 'admin' && ownerId !== user.role_id)) {
    logger.warn({ fn: 'assertOwner', resource, id, userId: user.id }, `User ${user.id} does not own ${resource} ${id}`);
    throw notFound(`${resource[0].toUpperCase()}${resource.slice(1)} not found`);
  }
  return id;
};

/** Lets the request through only for the owner of the resource in the URL. Must run after authMiddleware. */
const requireOwner = (resource: Resource, param: string): RequestHandler =>
  (req, res, next) => {
    assertOwner(req, resource, req.params[param]).then(() => next(), (error) => {
      res.locals.failure = 'Failed to verify access';
      next(error);
    });
  };

export const requireAssignmentOwner = requireOwner('assignment', 'assignmentId');
export const requireClassroomOwner = requireOwner('classroom', 'classroomId');
export const requireGroupOwner = requireOwner('group', 'groupId');
export const requireLabSessionOwner = requireOwner('lab session', 'sessionId');
export const requireLibraryOwner = requireOwner('library', 'libraryId');
export const requireProblemOwner = requireOwner('problem', 'problemId');
export const requireQuizOwner = requireOwner('quiz', 'quizId');
export const requireSchemaLibraryOwner = requireOwner('schema library', 'schemaLibraryId');
export const requireSubmissionOwner = requireOwner('submission', 'submissionId');
