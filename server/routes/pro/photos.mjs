// Work gallery (before/after photos) for professionals — upload, metadata and
// byte serving. Photos are optimized on the client (cropped, ≤1600px JPEG
// ~200-400KB) before upload, so rows stay small and are stored as bytea in
// Postgres — no external storage dependency. The raw image body rides in as
// image/* (bypassing the global JSON parser), validated here by magic bytes,
// kind and size.
import { raw } from "express";
import { query } from "../../db.mjs";
import { authRequired } from "../../auth.mjs";
import { createRouter } from "../wrap.mjs";
import { resolveProviderForUser } from "../../lib/pro.mjs";
import { photoLimiter } from "../../lib/ratelimit.mjs";

const api = createRouter();

const PHOTO_KINDS = ["before", "after"];
const MAX_PHOTOS_PER_KIND = 12;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // sanity cap — the client already optimizes
const PHOTO_MAGIC = [
  { mime: "image/jpeg", head: [0xff, 0xd8, 0xff] },
  { mime: "image/png", head: [0x89, 0x50, 0x4e, 0x47] },
  { mime: "image/webp", head: [0x52, 0x49, 0x46, 0x46] }, // RIFF….WEBP
];

function sniffImage(buf) {
  for (const { mime, head } of PHOTO_MAGIC) {
    if (buf.length < head.length || !head.every((b, i) => buf[i] === b)) continue;
    if (mime === "image/webp" && (buf.length < 12 || buf[8] !== 0x57 || buf[9] !== 0x45 || buf[10] !== 0x42 || buf[11] !== 0x50)) continue;
    return mime;
  }
  return null;
}

function parsePhotoDim(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= 8000 ? n : 0;
}

// The pro's own gallery metadata (drive the profile editor).
api.get("/providers/me/photos", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const { rows } = await query(
    `SELECT id, provider_id, kind, mime, width, height, created_at
     FROM provider_photos WHERE provider_id = $1 ORDER BY kind, id`,
    [pro.id]
  );
  res.json(rows);
});

// Public metadata list (no bytes) — powers the provider-card thumbnails.
api.get("/providers/:id/photos", async (req, res) => {
  const pid = Number(req.params.id);
  if (!Number.isInteger(pid)) return res.status(400).json({ error: "Invalid provider." });
  const { rows } = await query(
    `SELECT id, kind, mime, width, height, created_at
     FROM provider_photos WHERE provider_id = $1 ORDER BY kind, id`,
    [pid]
  );
  res.json(rows);
});

// Public bytes — direct <img> src.
api.get("/providers/:id/photos/:photoId", async (req, res) => {
  const pid = Number(req.params.id);
  const photoId = Number(req.params.photoId);
  if (!Number.isInteger(pid) || !Number.isInteger(photoId)) return res.status(400).json({ error: "Invalid photo." });
  const { rows } = await query(
    `SELECT mime, bytes FROM provider_photos WHERE id = $1 AND provider_id = $2`,
    [photoId, pid]
  );
  if (rows.length === 0) return res.status(404).json({ error: "Photo not found." });
  res.set("Content-Type", rows[0].mime);
  res.set("Cache-Control", "public, max-age=86400");
  res.set("X-Content-Type-Options", "nosniff");
  res.send(rows[0].bytes);
});

// Raw image upload (client already cropped + optimized).
api.post(
  "/providers/me/photos",
  authRequired,
  raw({ type: "image/*", limit: "3mb" }),
  photoLimiter,
  async (req, res) => {
    const pro = await resolveProviderForUser(req);
    if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
    if (pro.status === "suspended") {
      return res.status(403).json({ error: "Your profile is on hold — work photos are paused. Contact the ruralClap Nashik team." });
    }
    const kind = String(req.get("X-Photo-Kind") || "after").toLowerCase();
    if (!PHOTO_KINDS.includes(kind)) return res.status(400).json({ error: "Photo kind must be 'before' or 'after'." });
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length === 0) return res.status(400).json({ error: "Image body required." });
    if (buf.length > MAX_PHOTO_BYTES) {
      return res.status(400).json({ error: "Image is too large — photos are optimized on upload, keep them under 2MB." });
    }
    const mime = sniffImage(buf);
    if (!mime) return res.status(400).json({ error: "Only JPEG, PNG and WebP images are accepted." });
    const count = await query(
      `SELECT COUNT(*)::int AS n FROM provider_photos WHERE provider_id = $1 AND kind = $2`,
      [pro.id, kind]
    );
    if (count.rows[0].n >= MAX_PHOTOS_PER_KIND) {
      return res.status(400).json({ error: `You can add up to ${MAX_PHOTOS_PER_KIND} ${kind} photos — delete one first.` });
    }
    const row = await query(
      `INSERT INTO provider_photos (provider_id, kind, mime, width, height, bytes)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING id, kind, mime, width, height, created_at`,
      [pro.id, kind, mime, parsePhotoDim(req.get("X-Photo-Width")), parsePhotoDim(req.get("X-Photo-Height")), buf]
    );
    res.status(201).json({ photo: row.rows[0] });
  }
);

// Delete one of the pro's own photos.
api.delete("/providers/me/photos/:id", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const photoId = Number(req.params.id);
  if (!Number.isInteger(photoId)) return res.status(400).json({ error: "Invalid photo." });
  const del = await query(`DELETE FROM provider_photos WHERE id = $1 AND provider_id = $2`, [photoId, pro.id]);
  if (del.rowCount === 0) return res.status(404).json({ error: "Photo not found." });
  res.json({ ok: true });
});

export default api;
