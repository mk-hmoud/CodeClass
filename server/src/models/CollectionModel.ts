import pool from "../config/db";
import logger from "../config/logger";

export interface ProblemCollection {
  collectionId: number;
  name: string;
  problemCount: number;
  createdAt: string;
}

/** Raised when a collection name clashes with one the instructor already has. */
export class DuplicateCollectionError extends Error {
  constructor(name: string) {
    super(`A collection named "${name}" already exists.`);
    this.name = "DuplicateCollectionError";
  }
}

export const getCollectionsByInstructor = async (
  instructorId: number
): Promise<ProblemCollection[]> => {
  const { rows } = await pool.query(
    `SELECT c.collection_id AS "collectionId",
            c.name,
            c.created_at     AS "createdAt",
            (SELECT COUNT(*) FROM problem_collection_items i
              WHERE i.collection_id = c.collection_id) AS "problemCount"
       FROM problem_collections c
      WHERE c.instructor_id = $1
      ORDER BY c.name`,
    [instructorId]
  );
  return rows.map((r) => ({
    collectionId: r.collectionId,
    name: r.name,
    createdAt: r.createdAt,
    problemCount: Number(r.problemCount) || 0,
  }));
};

export const createCollection = async (
  instructorId: number,
  name: string
): Promise<ProblemCollection> => {
  try {
    const { rows } = await pool.query(
      `INSERT INTO problem_collections (instructor_id, name)
       VALUES ($1, $2)
       RETURNING collection_id AS "collectionId", name, created_at AS "createdAt"`,
      [instructorId, name]
    );
    return { ...rows[0], problemCount: 0 };
  } catch (err: any) {
    if (err?.code === "23505") throw new DuplicateCollectionError(name);
    logger.error({ fn: "createCollection", instructorId, err }, "Error creating collection");
    throw err;
  }
};

/** Rename an instructor's own collection. Returns false if it isn't theirs. */
export const renameCollection = async (
  instructorId: number,
  collectionId: number,
  name: string
): Promise<boolean> => {
  try {
    const { rowCount } = await pool.query(
      `UPDATE problem_collections SET name = $1
        WHERE collection_id = $2 AND instructor_id = $3`,
      [name, collectionId, instructorId]
    );
    return (rowCount ?? 0) > 0;
  } catch (err: any) {
    if (err?.code === "23505") throw new DuplicateCollectionError(name);
    throw err;
  }
};

export const deleteCollection = async (
  instructorId: number,
  collectionId: number
): Promise<boolean> => {
  const { rowCount } = await pool.query(
    `DELETE FROM problem_collections WHERE collection_id = $1 AND instructor_id = $2`,
    [collectionId, instructorId]
  );
  return (rowCount ?? 0) > 0;
};

/** True only when the collection exists AND belongs to this instructor. */
const ownsCollection = async (instructorId: number, collectionId: number): Promise<boolean> => {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM problem_collections WHERE collection_id = $1 AND instructor_id = $2`,
    [collectionId, instructorId]
  );
  return (rowCount ?? 0) > 0;
};

/**
 * Add problems to a collection. Both the collection and every problem must
 * belong to the instructor (foreign problems are silently skipped, never
 * leaked into someone else's collection). Returns false if the collection
 * isn't the instructor's.
 */
export const addProblemsToCollection = async (
  instructorId: number,
  collectionId: number,
  problemIds: number[]
): Promise<boolean> => {
  if (!(await ownsCollection(instructorId, collectionId))) return false;
  if (problemIds.length === 0) return true;
  await pool.query(
    `INSERT INTO problem_collection_items (collection_id, problem_id)
       SELECT $1, p.problem_id
         FROM problems p
        WHERE p.problem_id = ANY($2::int[]) AND p.instructor_id = $3
     ON CONFLICT DO NOTHING`,
    [collectionId, problemIds, instructorId]
  );
  return true;
};

export const removeProblemsFromCollection = async (
  instructorId: number,
  collectionId: number,
  problemIds: number[]
): Promise<boolean> => {
  if (!(await ownsCollection(instructorId, collectionId))) return false;
  if (problemIds.length === 0) return true;
  await pool.query(
    `DELETE FROM problem_collection_items
      WHERE collection_id = $1 AND problem_id = ANY($2::int[])`,
    [collectionId, problemIds]
  );
  return true;
};
