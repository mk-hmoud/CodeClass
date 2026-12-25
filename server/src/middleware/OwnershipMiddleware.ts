import { Request, Response, NextFunction, RequestHandler } from 'express';
import logger from '../config/logger';
import { getAssignmentOwnerInstructorId } from '../models/AssignmentModel';
import { getClassroomInstructorId } from '../models/GroupModel';
import { getProblemOwnerInstructorId } from '../models/ProblemModel';
import { getSubmissionOwnerInstructorId } from '../models/SubmissionModel';

const MAX_ID = 2147483647; // Postgres INT

/**
 * Lets the request through only for the instructor who owns the resource named
 * by a route parameter, or an admin. Must run after authMiddleware. Someone
 * else's resource and one that does not exist look the same: 404.
 */
const requireOwner = (
  resource: string,
  param: string,
  getOwnerInstructorId: (id: number) => Promise<number | null>
): RequestHandler =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const fn = 'requireOwner';
    const user = req.user;
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    if (user.role !== 'instructor' && user.role !== 'admin') {
      logger.warn({ fn, resource, userId: user.id, role: user.role }, 'Role may not manage this resource');
      res.status(403).json({ success: false, message: 'Forbidden: insufficient permissions' });
      return;
    }

    const id = Number(req.params[param]);
    if (!Number.isInteger(id) || id <= 0 || id > MAX_ID) {
      res.status(400).json({ success: false, message: `Invalid ${resource} ID` });
      return;
    }

    try {
      const ownerId = await getOwnerInstructorId(id);
      if (ownerId === null || (user.role !== 'admin' && ownerId !== user.role_id)) {
        logger.warn({ fn, resource, id, userId: user.id }, `User ${user.id} does not own ${resource} ${id}`);
        res.status(404).json({ success: false, message: `${resource[0].toUpperCase()}${resource.slice(1)} not found` });
        return;
      }
    } catch (error) {
      logger.error({ fn, resource, id, error }, `Ownership check failed: ${error}`);
      res.status(500).json({ success: false, message: 'Failed to verify access' });
      return;
    }
    next();
  };

export const requireAssignmentOwner = requireOwner('assignment', 'assignmentId', getAssignmentOwnerInstructorId);
export const requireProblemOwner = requireOwner('problem', 'problemId', getProblemOwnerInstructorId);
export const requireSubmissionOwner = requireOwner('submission', 'submissionId', getSubmissionOwnerInstructorId);
export const requireClassroomOwner = requireOwner('classroom', 'classroomId', getClassroomInstructorId);
