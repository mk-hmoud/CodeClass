import pool, { withTransaction } from "../config/db";
import { notFound } from "../utils/errors";
import { LibraryInput } from "../schemas/library";
import { Library } from "../types";

export const createLibrary = async (
  instructorId: number,
  data: LibraryInput
): Promise<{ libraryId: number }> => {
  return withTransaction(async (client) => {
    const insertLibraryQuery = `
      INSERT INTO libraries (instructor_id, name, description)
      VALUES ($1, $2, $3)
      RETURNING library_id
    `;
    const result = await client.query(insertLibraryQuery, [
      instructorId,
      data.name,
      data.description || null,
    ]);
    const libraryId: number = result.rows[0].library_id;

    if (data.files && data.files.length > 0) {
      const insertFileQuery = `
        INSERT INTO library_files (library_id, language_id, content)
        VALUES ($1, $2, $3)
      `;
      for (const file of data.files) {
        await client.query(insertFileQuery, [
          libraryId,
          file.languageId,
          file.content,
        ]);
      }
    }
    return { libraryId };
  });
};

export const getLibraryById = async (
  libraryId: number
): Promise<Library | null> => {
  const query = `SELECT * FROM libraries WHERE library_id = $1`;
  const result = await pool.query(query, [libraryId]);
  if (result.rows.length === 0) return null;
  const row = result.rows[0];

  const filesQuery = `
    SELECT language_id, content FROM library_files
    WHERE library_id = $1
    ORDER BY language_id ASC
  `;
  const filesResult = await pool.query(filesQuery, [libraryId]);

  const library: Library = {
    libraryId: row.library_id,
    instructorId: row.instructor_id,
    name: row.name,
    description: row.description,
    created_at: row.created_at,
    files: filesResult.rows.map((f: any) => ({
      languageId: f.language_id,
      content: f.content,
    })),
  };
  return library;
};

export const getLibrariesByInstructor = async (
  instructorId: number
): Promise<Omit<Library, "files">[]> => {
  const query = `
    SELECT library_id, instructor_id, name, description, created_at
    FROM libraries
    WHERE instructor_id = $1
    ORDER BY created_at DESC
  `;
  const result = await pool.query(query, [instructorId]);
  return result.rows.map((row: any) => ({
    libraryId: row.library_id,
    instructorId: row.instructor_id,
    name: row.name,
    description: row.description,
    created_at: row.created_at,
  }));
};

export const updateLibrary = async (
  libraryId: number,
  data: LibraryInput
): Promise<Library> => {
  await withTransaction(async (client) => {
    const updateQuery = `
      UPDATE libraries
      SET name = $1, description = $2
      WHERE library_id = $3
    `;
    await client.query(updateQuery, [
      data.name,
      data.description || null,
      libraryId,
    ]);

    await client.query(`DELETE FROM library_files WHERE library_id = $1`, [
      libraryId,
    ]);

    if (data.files && data.files.length > 0) {
      const insertFileQuery = `
        INSERT INTO library_files (library_id, language_id, content)
        VALUES ($1, $2, $3)
      `;
      for (const file of data.files) {
        await client.query(insertFileQuery, [
          libraryId,
          file.languageId,
          file.content,
        ]);
      }
    }
  });

  const updated = await getLibraryById(libraryId);
  if (!updated) {
    throw notFound("Library not found");
  }
  return updated;
};

export const deleteLibrary = async (libraryId: number): Promise<void> => {
  const query = `DELETE FROM libraries WHERE library_id = $1`;
  await pool.query(query, [libraryId]);
};

/** The code of every library linked to a problem in an assignment, for one
 *  language and in link order. Null when there is none. */
export const getLibraryCodeForAssignment = async (
  assignmentId: number,
  languageName: string,
  problemId?: number
): Promise<string | null> => {
  const { rows } = await pool.query(
    `SELECT lf.content
       FROM assignment_problem_libraries apl
       JOIN library_files lf ON lf.library_id = apl.library_id
       JOIN languages l ON l.language_id = lf.language_id
      WHERE apl.assignment_id = $1 AND l.name = $2
        -- Without a problemId: the assignment's first problem.
        AND apl.problem_id = COALESCE($3, (
          SELECT ap.problem_id FROM assignment_problems ap
           WHERE ap.assignment_id = $1
           ORDER BY ap.position, ap.problem_id LIMIT 1
        ))
      ORDER BY apl.position, apl.library_id`,
    [assignmentId, languageName, problemId ?? null]
  );
  return rows.length > 0 ? rows.map((r) => r.content).join("\n\n") : null;
};

export const getLibraryOwnerInstructorId = async (libraryId: number): Promise<number | null> => {
  const { rows } = await pool.query(`SELECT instructor_id FROM libraries WHERE library_id = $1`, [libraryId]);
  return rows[0]?.instructor_id ?? null;
};
