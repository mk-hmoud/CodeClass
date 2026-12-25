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
import { labGroup, newLabGroup, roster, rosterImport } from '../schemas/classroom';
import { notFound } from '../utils/errors';
import { handler } from '../utils/handler';
import { bodyOf } from '../utils/input';

const existingGroup = async (req: Request) => {
  const group = await getGroupById(Number(req.params.groupId));
  if (!group) throw notFound('Group not found');
  return group;
};

export const createGroupController = handler('Failed to create group', async (req, res) => {
  const { classroomId, ...group } = bodyOf(req, newLabGroup);
  await assertOwner(req, 'classroom', classroomId);
  res.status(201).json({ success: true, data: await createGroup(classroomId, group) });
});

export const getGroupsController = handler('Failed to fetch groups', async (req, res) => {
  const classroomId = await assertOwner(req, 'classroom', req.query.classroomId);
  res.json({ success: true, data: await getGroupsByClassroom(classroomId) });
});

export const updateGroupController = handler('Failed to update group', async (req, res) => {
  await updateGroup(Number(req.params.groupId), bodyOf(req, labGroup));
  res.json({ success: true, message: 'Group updated successfully' });
});

export const deleteGroupController = handler('Failed to delete group', async (req, res) => {
  await deleteGroup(Number(req.params.groupId));
  res.json({ success: true, message: 'Group deleted successfully' });
});

export const setGroupRosterController = handler('Failed to set roster', async (req, res) => {
  const { studentIds } = bodyOf(req, roster);
  const { groupId, classroomId } = await existingGroup(req);
  await setGroupRoster(groupId, classroomId, studentIds);
  res.json({ success: true, message: 'Roster updated successfully' });
});

export const importGroupRostersController = handler('Failed to import group rosters', async (req, res) => {
  const { classroomId, buckets } = bodyOf(req, rosterImport);
  await assertOwner(req, 'classroom', classroomId);
  res.json({ success: true, data: await importGroupRosters(classroomId, buckets) });
});
