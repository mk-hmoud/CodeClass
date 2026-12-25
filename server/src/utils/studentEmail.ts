/**
 * Student accounts sign in as <student number>@<domain>. The client builds the
 * same address from a roster row (client/src/lib/roster.ts): change both.
 */
const STUDENT_EMAIL_DOMAIN = 'eul.edu.tr';

export const studentEmail = (studentNumber: string): string =>
  `${studentNumber}@${STUDENT_EMAIL_DOMAIN}`;
