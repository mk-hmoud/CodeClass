import { z } from 'zod';
import { id, NAME_LENGTH, optionalDate, optionalText, requiredText } from '../utils/input';

const time = (label: string) =>
  z
    .string({ invalid_type_error: `${label} is not a valid time.` })
    .refine((s) => !s || /^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s), `${label} is not a valid time.`)
    .nullish()
    .transform((s) => s || null);

const studentIds = z.array(id('student'), { message: 'Expected a list of students.' });

export const newClassroom = z.object({ name: requiredText('A classroom name', NAME_LENGTH).transform((s) => s.trim()) });
export const joinCode = z.object({ code: requiredText('A classroom code', 50).transform((s) => s.trim().toUpperCase()) });
export const studentToReset = z.object({ email: requiredText('A student email').transform((s) => s.trim()) });

// ── Lab groups and attendance ─────────────────────────────────────────────────

export const labGroup = z.object({
  name: requiredText('A group name', NAME_LENGTH),
  dayOfWeek: z.number().int().min(0).max(6).nullish(),
  startTime: time('The start time'),
  endTime: time('The end time'),
});
export type LabGroupInput = z.output<typeof labGroup>;
export const newLabGroup = labGroup.extend({ classroomId: id('classroom') });

export const roster = z.object({ studentIds });

export const rosterImport = z.object({
  classroomId: id('classroom'),
  buckets: z
    .array(z.object({ groupNumber: id('group'), studentIds }), { message: 'Expected a list of groups.' })
    .min(1, 'There are no groups to import.'),
});
export type RosterBucket = z.output<typeof rosterImport>['buckets'][number];

export const labSession = z.object({
  classroomId: id('classroom'),
  groupId: id('group').nullish(),
  sessionDate: optionalDate('The session date').refine((date) => date !== null, 'The session date is required.').transform((date) => date!),
});

const attendanceRecord = z.object({
  studentId: id('student'),
  status: z.enum(['present', 'absent', 'excused'], { message: 'Attendance must be present, absent or excused.' }),
});
export type AttendanceRecord = z.output<typeof attendanceRecord>;
export const attendance = z.object({ records: z.array(attendanceRecord, { message: 'Expected a list of attendance records.' }) });

// ── Uploaded student lists ────────────────────────────────────────────────────

/** Spreadsheets give numbers for some cells and nothing for others. */
const cell = (label: string) =>
  z
    .union([z.string(), z.number()], { message: `${label} must be text.` })
    .nullish()
    .transform((value) => String(value ?? '').trim())
    .pipe(optionalText(label, 200))
    .transform((value) => value ?? '');

const rosterRow = z.object({ first_name: cell('A first name'), last_name: cell('A last name'), student_number: cell('A student number') });
export type RosterRow = z.output<typeof rosterRow>;

/** Rows without a student number are skipped later, not refused. */
export const studentList = z.object({ students: z.array(rosterRow, { message: 'Expected a list of students.' }) });
export const emailList = z.object({ emails: z.array(z.string(), { message: 'Expected a list of emails.' }) });
