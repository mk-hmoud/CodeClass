import { nanoid } from "nanoid";
import pool from "../config/db";

export interface StoredAsset {
  contentType: string;
  bytes: Buffer;
}

export const createAsset = async (
  instructorId: number,
  contentType: string,
  bytes: Buffer
): Promise<string> => {
  const assetId = nanoid(21);
  await pool.query(
    `INSERT INTO problem_assets (asset_id, instructor_id, content_type, byte_size, bytes)
     VALUES ($1, $2, $3, $4, $5)`,
    [assetId, instructorId, contentType, bytes.length, bytes]
  );
  return assetId;
};

export const getAsset = async (assetId: string): Promise<StoredAsset | null> => {
  const { rows } = await pool.query(
    `SELECT content_type, bytes FROM problem_assets WHERE asset_id = $1`,
    [assetId]
  );
  if (rows.length === 0) return null;
  return { contentType: rows[0].content_type, bytes: rows[0].bytes as Buffer };
};
