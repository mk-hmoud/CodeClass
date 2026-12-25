import pool from "../config/db";
import { Language } from "../types"

export const getLanguages = async (): Promise<Language[]> => {
  // The languages table has no uniqueness constraint on name, and duplicate
  // rows have crept in (same name, different language_id) -- dedupe here so
  // callers never see the same language listed multiple times.
  const query = `
    SELECT DISTINCT ON (name) *
    FROM languages
    ORDER BY name, language_id
  `;
  const result = await pool.query(query);
  return result.rows;
};
