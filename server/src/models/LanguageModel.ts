import pool from "../config/db";
import logger from "../config/logger";
import { Language } from "../types"

export const getLanguages = async (): Promise<Language[]> => {
  const functionName = "getLanguages";
  try {
    logger.debug({ fn: functionName }, "Fetching all languages.");
    // The languages table has no uniqueness constraint on name, and duplicate
    // rows have crept in (same name, different language_id) -- dedupe here so
    // callers never see the same language listed multiple times.
    const query = `
      SELECT DISTINCT ON (name) *
      FROM languages
      ORDER BY name, language_id
    `;
    const result = await pool.query(query);
    logger.debug(
      { fn: functionName, count: result.rowCount },
      `Fetched ${result.rowCount} languages.`
    );
    return result.rows;
  } catch (error) {
    logger.error({ fn: functionName, error }, `Error fetching languages: ${error}`);
    throw error;
  }
};
