import { toast } from "sonner";

// Shared by the admin account import, admin classroom enrollment and the
// instructor group-roster import: all three read the same roster CSV.
// Bulk import derives each student's address this way (server
// AdminController.bulkCreateUsers), so the same rule turns a roster row back
// into the account it created.
const STUDENT_EMAIL_DOMAIN = "eul.edu.tr";

// `lab_group` is optional: account import ignores it, the instructor's group
// roster import uses it. One file therefore serves both steps.
export type RosterRow = {
  first_name: string;
  last_name: string;
  student_number: string;
  lab_group?: string;
};

export const STUDENT_EMAIL_FOR = (studentNumber: string) =>
  `${studentNumber}@${STUDENT_EMAIL_DOMAIN}`;

// Returns null when the header is unusable, which each caller reports in its
// own words. Extra columns beyond the three required ones are preserved.
export const parseRosterCsv = (text: string): RosterRow[] | null => {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length === 0) return null;

  const headers = lines[0].toLowerCase().split(',').map(h => h.trim());
  if (!['first_name', 'last_name', 'student_number'].every(h => headers.includes(h))) {
    return null;
  }

  return lines
    .slice(1)
    .map(line => {
      const values = line.split(',');
      const row: Record<string, string> = {};
      headers.forEach((h, i) => { row[h] = values[i]?.trim() ?? ''; });
      return row as RosterRow;
    })
    .filter(r => r.first_name && r.last_name && r.student_number);
};

/** The students in a roster file the user picked. Tells the user what is wrong
 *  with an unusable file, and gives null. */
export const readRoster = async (file: File): Promise<RosterRow[] | null> => {
  const rows = parseRosterCsv(await file.text().catch(() => ""));
  if (rows === null) toast.error("Invalid CSV. The header must include: first_name,last_name,student_number");
  else if (rows.length === 0) toast.error("No students found in the CSV");
  return rows?.length ? rows : null;
};

/**
 * Turns the one-time credential list into a file the instructor keeps. The
 * passwords exist nowhere else once this response is gone -- only hashes are
 * stored -- so the download is the artefact, not a convenience.
 */
export const credentialsCsv = (
  rows: { first_name: string; last_name: string; student_number: string; email: string; password: string }[]
): string => {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = "first_name,last_name,student_number,email,password";
  const body = rows.map((r) =>
    [r.first_name, r.last_name, r.student_number, r.email, r.password].map(esc).join(",")
  );
  return [header, ...body].join("\n") + "\n";
};

/** Hands the browser a file to save. */
export const downloadCsv = (filename: string, csv: string): void => {
  // \uFEFF so Excel opens the Turkish characters in the names as UTF-8 rather
  // than mojibake; the instructor opens this in Excel.
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};
