import { createAsset, getAsset } from "../models/AssetModel";
import { badRequest, notFound } from "../utils/errors";
import { handler } from "../utils/handler";

const ALLOWED = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml",
]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/** Parse { dataUrl } or { base64, contentType } into a validated image buffer. */
const parseImageBody = (body: any): { contentType: string; bytes: Buffer } => {
  let rawType: string;
  let b64: string;

  if (typeof body?.dataUrl === "string") {
    const m = body.dataUrl.match(/^data:([^;,]+)(;base64)?,([\s\S]*)$/);
    if (!m || !m[2]) throw badRequest("Expected a base64 data URL.");
    rawType = m[1];
    b64 = m[3];
  } else if (typeof body?.base64 === "string" && typeof body?.contentType === "string") {
    rawType = body.contentType;
    b64 = body.base64;
  } else {
    throw badRequest("Send an image as { dataUrl } or { base64, contentType }.");
  }

  const contentType = rawType.toLowerCase().trim();
  if (!ALLOWED.has(contentType)) {
    throw badRequest("Unsupported image type. Use PNG, JPEG, GIF, WebP or SVG.");
  }

  const bytes = Buffer.from(b64, "base64");
  if (bytes.length === 0) throw badRequest("Empty image.");
  if (bytes.length > MAX_BYTES) throw badRequest("Image is too large (max 5 MB).");

  return { contentType, bytes };
};

export const uploadAssetController = handler("Failed to store image", async (req, res) => {
  const { contentType, bytes } = parseImageBody(req.body);
  const assetId = await createAsset(req.user!.role_id, contentType, bytes);
  res.status(201).json({ success: true, data: { url: `/api/assets/${assetId}` } });
});

export const getAssetController = handler("Failed to read image", async (req, res) => {
  const asset = await getAsset(String(req.params.assetId));
  if (!asset) throw notFound("Not found");
  res.setHeader("Content-Type", asset.contentType);
  // An SVG opened directly is a document and can carry scripts. These keep it
  // from running any, or from being treated as anything but an image.
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
  // Ids are immutable content addresses, so cache hard.
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.status(200).end(asset.bytes);
});
