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

export const getLibraryCodeForAssignment = async (
  assignmentId: number,
  languageName: string,
  problemId?: number
): Promise<string | null> => {
  // A problem can link several libraries (assignment_problem_libraries):
  // concatenate their code for this language, in link order.
  const multiQuery = `
    SELECT lf.content
    FROM assignment_problem_libraries apl
    JOIN library_files lf ON lf.library_id = apl.library_id
    JOIN languages l ON l.language_id = lf.language_id
    WHERE apl.assignment_id = $1 AND apl.problem_id = $3 AND l.name = $2
    ORDER BY apl.position, apl.library_id
  `;
  const multi = await pool.query(multiQuery, [assignmentId, languageName, problemId ?? null]);
  if (multi.rows.length > 0) {
    return multi.rows.map((r) => r.content).join("\n\n");
  }

  // Fallback for problems with no linked set: the legacy per-problem library,
  // then the assignment-level library.
  const query = `
    SELECT lf.content
    FROM assignments a
    LEFT JOIN assignment_problems ap
      ON ap.assignment_id = a.assignment_id AND ap.problem_id = $3
    JOIN library_files lf ON lf.library_id = COALESCE(ap.library_id, a.library_id)
    JOIN languages l ON l.language_id = lf.language_id
    WHERE a.assignment_id = $1 AND l.name = $2
  `;
  const { rows } = await pool.query(query, [assignmentId, languageName, problemId ?? null]);
  return rows[0]?.content ?? null;
};

export const getLibraryOwnerInstructorId = async (libraryId: number): Promise<number | null> => {
  const { rows } = await pool.query(`SELECT instructor_id FROM libraries WHERE library_id = $1`, [libraryId]);
  return rows[0]?.instructor_id ?? null;
};
