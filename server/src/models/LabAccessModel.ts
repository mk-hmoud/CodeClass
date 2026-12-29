import pool from '../config/db';

export interface LabLimit {
  /** Addresses and ranges of the labs. */
  networks: string[];
  /** Off: visits from elsewhere are recorded but not refused. */
  enforced: boolean;
}

export const getLabLimit = async (): Promise<LabLimit> => {
  const { rows } = await pool.query(`SELECT lab_networks AS networks, lab_limit_enforced AS enforced FROM system_settings WHERE id = 1`);
  return rows[0] ?? { networks: [], enforced: false };
};

export const setLabLimit = async ({ networks, enforced }: LabLimit): Promise<void> => {
  await pool.query(`UPDATE system_settings SET lab_networks = $1, lab_limit_enforced = $2, updated_at = now() WHERE id = 1`, [networks, enforced]);
};

export const isLabsOnly = async (assignmentId: number): Promise<boolean> => {
  const { rows } = await pool.query(`SELECT labs_only FROM assignments WHERE assignment_id = $1`, [assignmentId]);
  return rows[0]?.labs_only ?? false;
};

export const recordLabVisit = async (studentId: number, address: string): Promise<void> => {
  const { rows } = await pool.query(
    `INSERT INTO lab_visits (student_id, address) VALUES ($1, $2)
     ON CONFLICT (student_id, address) DO UPDATE SET last_seen = now()
     RETURNING (xmax = 0) AS "isNew"`,
    [studentId, address]
  );
  if (rows[0].isNew) await pool.query(`DELETE FROM lab_visits WHERE last_seen < now() - interval '90 days'`);
};

/** Where students opened labs-only assignments from, the most used first. */
export const getLabVisits = async (): Promise<{ address: string; students: number; lastSeen: Date }[]> => {
  const { rows } = await pool.query(
    `SELECT address, count(*)::int AS students, max(last_seen) AS "lastSeen"
       FROM lab_visits WHERE last_seen >= now() - interval '90 days'
      GROUP BY address ORDER BY students DESC, "lastSeen" DESC LIMIT 100`
  );
  return rows;
};
