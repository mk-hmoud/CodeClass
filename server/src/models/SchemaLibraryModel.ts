import pool from "../config/db";
import { SchemaLibraryInput } from "../schemas/library";
import { SchemaLibrary } from "../types";
import { conflict, isDuplicate } from "../utils/errors";

const explainDuplicate = (name: string) => (error: unknown): never => {
  throw isDuplicate(error) ? conflict(`You already have a schema library named "${name}".`) : error;
};

const mapRow = (row: any): SchemaLibrary => ({
  schemaLibraryId: row.schema_library_id,
  instructorId: row.instructor_id,
  name: row.name,
  description: row.description,
  setupSql: row.setup_sql,
  created_at: row.created_at,
});

export const createSchemaLibrary = async (
  instructorId: number,
  data: SchemaLibraryInput
): Promise<SchemaLibrary> => {
  const query = `
    INSERT INTO schema_libraries (instructor_id, name, description, setup_sql)
    VALUES ($1, $2, $3, $4)
    RETURNING *
  `;
  const { rows } = await pool.query(query, [
    instructorId,
    data.name,
    data.description || null,
    data.setupSql,
  ]).catch(explainDuplicate(data.name));
  return mapRow(rows[0]);
};

export const getSchemaLibraryById = async (
  schemaLibraryId: number
): Promise<SchemaLibrary | null> => {
  const { rows } = await pool.query(
    `SELECT * FROM schema_libraries WHERE schema_library_id = $1`,
    [schemaLibraryId]
  );
  if (rows.length === 0) return null;
  return mapRow(rows[0]);
};

export const getSchemaLibrariesByInstructor = async (
  instructorId: number
): Promise<SchemaLibrary[]> => {
  const { rows } = await pool.query(
    `SELECT * FROM schema_libraries WHERE instructor_id = $1 ORDER BY created_at DESC`,
    [instructorId]
  );
  return rows.map(mapRow);
};

export const updateSchemaLibrary = async (
  schemaLibraryId: number,
  data: SchemaLibraryInput
): Promise<SchemaLibrary> => {
  const query = `
    UPDATE schema_libraries
    SET name = $1, description = $2, setup_sql = $3
    WHERE schema_library_id = $4
    RETURNING *
  `;
  const { rows } = await pool.query(query, [
    data.name,
    data.description || null,
    data.setupSql,
    schemaLibraryId,
  ]).catch(explainDuplicate(data.name));
  return mapRow(rows[0]);
};

export const deleteSchemaLibrary = async (schemaLibraryId: number): Promise<void> => {
  await pool.query(`DELETE FROM schema_libraries WHERE schema_library_id = $1`, [schemaLibraryId]);
};

export const getSchemaLibraryOwnerInstructorId = async (schemaLibraryId: number): Promise<number | null> => {
  const { rows } = await pool.query(`SELECT instructor_id FROM schema_libraries WHERE schema_library_id = $1`, [schemaLibraryId]);
  return rows[0]?.instructor_id ?? null;
};
