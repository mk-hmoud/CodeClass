import { Request, Response } from "express";
import logger from "../config/logger";
import { createAsset, getAsset } from "../models/AssetModel";

const ALLOWED = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml",
]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/** Parse { dataUrl } or { base64, contentType } into a validated image buffer. */
const parseImageBody = (body: any): { contentType: string; bytes: Buffer } | { error: string } => {
  let rawType: string;
  let b64: string;

  if (typeof body?.dataUrl === "string") {
    const m = body.dataUrl.match(/^data:([^;,]+)(;base64)?,([\s\S]*)$/);
    if (!m || !m[2]) return { error: "Expected a base64 data URL." };
    rawType = m[1];
    b64 = m[3];
  } else if (typeof body?.base64 === "string" && typeof body?.contentType === "string") {
    rawType = body.contentType;
    b64 = body.base64;
  } else {
    return { error: "Send an image as { dataUrl } or { base64, contentType }." };
  }

  const contentType = rawType.toLowerCase().trim();
  if (!ALLOWED.has(contentType)) {
    return { error: "Unsupported image type. Use PNG, JPEG, GIF, WebP or SVG." };
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(b64, "base64");
  } catch {
    return { error: "Image data is not valid base64." };
  }
  if (bytes.length === 0) return { error: "Empty image." };
  if (bytes.length > MAX_BYTES) return { error: "Image is too large (max 5 MB)." };

  return { contentType, bytes };
};

export const uploadAssetController = async (req: Request, res: Response): Promise<void> => {
  if (!req.user || !req.user.role_id) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  const parsed = parseImageBody(req.body);
  if ("error" in parsed) {
    res.status(400).json({ success: false, message: parsed.error });
    return;
  }
  try {
    const assetId = await createAsset(req.user.role_id as number, parsed.contentType, parsed.bytes);
    res.status(201).json({ success: true, data: { url: `/api/assets/${assetId}` } });
  } catch (err) {
    logger.error({ fn: "uploadAsset", err }, "Error storing asset");
    res.status(500).json({ success: false, message: "Failed to store image" });
  }
};

export const getAssetController = async (req: Request, res: Response): Promise<void> => {
  try {
    const asset = await getAsset(String(req.params.assetId));
    if (!asset) {
      res.status(404).json({ success: false, message: "Not found" });
      return;
    }
    res.setHeader("Content-Type", asset.contentType);
    // An SVG opened directly is a document and can carry scripts. These keep it
    // from running any, or from being treated as anything but an image.
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
    // Ids are immutable content addresses, so cache hard.
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.status(200).end(asset.bytes);
  } catch (err) {
    logger.error({ fn: "getAsset", err }, "Error reading asset");
    res.status(500).json({ success: false, message: "Failed to read image" });
  }
};
