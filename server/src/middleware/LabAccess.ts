import { Request } from 'express';
import logger from '../config/logger';
import { getLabLimit, isLabsOnly, recordLabVisit } from '../models/LabAccessModel';
import { forbidden } from '../utils/errors';
import { isInNetworks, plainAddress } from '../utils/networks';

export const OUTSIDE_LABS = 'This assignment can only be done on the lab computers.';

/**
 * Refuses a student who is not in the labs when the assignment is labs-only.
 * While the limit is off for the site, it only records where they are. Call it
 * after checking that the student may see the assignment at all.
 */
export const assertInLabs = async (req: Request, assignmentId: number): Promise<void> => {
  const user = req.user!;
  if (user.role !== 'student' || !(await isLabsOnly(assignmentId))) return;

  const address = plainAddress(req.ip);
  await recordLabVisit(user.role_id, address).catch((err) =>
    logger.error({ fn: 'assertInLabs', err }, 'Could not record where a labs-only assignment was opened')
  );
  const { networks, enforced } = await getLabLimit();
  if (isInNetworks(address, networks)) return;
  logger.info({ fn: 'assertInLabs', assignmentId, enforced }, enforced ? 'Refused outside the labs' : 'Outside the labs, but the limit is off');
  if (enforced) throw forbidden(OUTSIDE_LABS);
};
