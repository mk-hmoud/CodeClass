import { api } from './APIclient';
import { LabGroup } from '../types/Group';

export type GroupData = Pick<LabGroup, 'name' | 'dayOfWeek' | 'startTime' | 'endTime'>;

export interface GroupRosterBucket {
  groupNumber: number;
  studentIds: number[];
}

export interface ImportRostersResult {
  created: string[];
  assignments: { name: string; count: number }[];
}

export const getGroups = (classroomId: number) => api.get<LabGroup[]>('/groups', { classroomId });
export const createGroup = (group: GroupData & { classroomId: number }) => api.post<{ groupId: number }>('/groups', group);
export const updateGroup = (groupId: number, group: GroupData) => api.put(`/groups/${groupId}`, group);
export const deleteGroup = (groupId: number) => api.delete(`/groups/${groupId}`);
export const setGroupRoster = (groupId: number, studentIds: number[]) => api.put(`/groups/${groupId}/roster`, { studentIds });

/** Creates the groups that are missing ("Group-N") and sets every roster at once. */
export const importGroupRosters = (classroomId: number, buckets: GroupRosterBucket[]) =>
  api.post<ImportRostersResult>('/groups/import-rosters', { classroomId, buckets });
