import { Request } from 'express';
import { assertOwner } from '../middleware/OwnershipMiddleware';
import {
  createGroup,
  deleteGroup,
  getGroupById,
  getGroupsByClassroom,
  importGroupRosters,
  setGroupRoster,
  updateGroup,
} from '../models/GroupModel';
import { LabGroupCreationData } from '../types';
import { badRequest, notFound } from '../utils/errors';
import { handler } from '../utils/handler';

const groupFrom = (req: Request, classroomId: number): LabGroupCreationData => ({
  classroomId,
  name: req.body.name,
  dayOfWeek: req.body.dayOfWeek,
  startTime: req.body.startTime,
  endTime: req.body.endTime,
});

const existingGroup = async (req: Request) => {
  const group = await getGroupById(Number(req.params.groupId));
  if (!group) throw notFound('Group not found');
  return group;
};

export const createGroupController = handler('Failed to create group', async (req, res) => {
  const classroomId = await assertOwner(req, 'classroom', req.body.classroomId);
  res.status(201).json({ success: true, data: await createGroup(groupFrom(req, classroomId)) });
});

export const getGroupsController = handler('Failed to fetch groups', async (req, res) => {
  const classroomId = await assertOwner(req, 'classroom', req.query.classroomId);
  res.json({ success: true, data: await getGroupsByClassroom(classroomId) });
});

export const updateGroupController = handler('Failed to update group', async (req, res) => {
  const { groupId, classroomId } = await existingGroup(req);
  await updateGroup(groupId, groupFrom(req, classroomId));
  res.json({ success: true, message: 'Group updated successfully' });
});

export const deleteGroupController = handler('Failed to delete group', async (req, res) => {
  await deleteGroup(Number(req.params.groupId));
  res.json({ success: true, message: 'Group deleted successfully' });
});

export const setGroupRosterController = handler('Failed to set roster', async (req, res) => {
  const { groupId, classroomId } = await existingGroup(req);
  const studentIds: number[] = Array.isArray(req.body.studentIds) ? req.body.studentIds.map(Number) : [];
  await setGroupRoster(groupId, classroomId, studentIds);
  res.json({ success: true, message: 'Roster updated successfully' });
});

export const importGroupRostersController = handler('Failed to import group rosters', async (req, res) => {
  const classroomId = await assertOwner(req, 'classroom', req.body.classroomId);
  // Entries without a positive whole group number are dropped.
  const raw: { groupNumber?: unknown; studentIds?: unknown }[] = Array.isArray(req.body.buckets) ? req.body.buckets : [];
  const buckets = raw
    .map((b) => ({
      groupNumber: Number(b?.groupNumber),
      studentIds: Array.isArray(b?.studentIds) ? b.studentIds.map(Number).filter(Number.isFinite) : [],
    }))
    .filter((b) => Number.isInteger(b.groupNumber) && b.groupNumber > 0);
  if (buckets.length === 0) throw badRequest('No valid groups to import');
  res.json({ success: true, data: await importGroupRosters(classroomId, buckets) });
});
