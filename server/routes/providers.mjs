// Partner applications + the professional dashboard (job queue, stats, reviews,
// profile, notifications and payout requests).
import { raw } from "express";
import { query } from "../db.mjs";
import { authRequired, verifyToken } from "../auth.mjs";
import { createRouter } from "./wrap.mjs";
import { deriveServiceAreas, validateCoverage } from "../lib/geo.mjs";
import { applyLimiter, coverageLimiter, payoutLimiter, photoLimiter } from "../lib/ratelimit.mjs";
import { notifyCustomer } from "../lib/notify.mjs";
import { toCsv } from "../csv.mjs";
import { KEEP_SQL } from "../constants.mjs";

const api = createRouter();

/* Bearer token if present — never blocks the request. */
function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (token) {
    try {
      req.user = verifyToken(token);
    } catch {
      /* stale token — treat as signed out */
    }
  }
  next();
}

/* Resolve the provider profile linked to the signed-in user. */
async function resolveProviderForUser(req) {
  if (!req.user) return null;
  let row = await query(`SELECT * FROM providers WHERE user_id = $1`, [req.user.id]);
  if (row.rowCount === 0 && req.user.phone) {
    row = await query(`SELECT * FROM providers WHERE phone = $1`, [req.user.phone]);
  }
  if (row.rowCount === 0 && req.user.email) {
    row = await query(`SELECT * FROM providers WHERE lower(email) = lower($1)`, [req.user.email]);
  }
  return row.rows[0] || null;
}

/* ---------- professionals ---------- */

api.post("/providers/apply", optionalAuth, applyLimiter, async (req, res) => {
  const { name, phone, locality, experienceYears, bio, serviceIds } = req.body || {};
  if (!name || !phone || !locality) {
    return res.status(400).json({ error: "Name, phone and locality are required." });
  }
  const ids = Array.isArray(serviceIds) ? serviceIds.filter((x) => Number.isInteger(Number(x))).map(Number) : [];
  const uniq = [...new Set(ids)];
  if (uniq.length === 0) {
    return res.status(400).json({ error: "Select at least one service you offer." });
  }
  const valid = await query(`SELECT id FROM services WHERE id = ANY($1::int[]) AND active = TRUE`, [uniq]);
  if (valid.rowCount !== uniq.length) {
    return res.status(400).json({ error: "One or more services are not available in the catalog." });
  }
  const row = await query(
    `INSERT INTO providers (name, phone, bio, experience_years, verified, locality, service_ids, jobs_done, user_id)
     VALUES ($1,$2,$3,$4,false,$5,$6,0,$7) RETURNING *`,
    [name.trim(), phone.trim(), bio || null, Number(experienceYears) || 1, locality, uniq, req.user?.id ?? null]
  );
  res.status(201).json({ provider: row.rows[0] });
});

/* ---------- professional dashboard ---------- */

// Profile linked to the signed-in pro account
api.get("/providers/me", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  res.json(pro);
});

// Stats: earnings, jobs done, rating, queue sizes
api.get("/providers/me/stats", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const [agg, monthly, money, history] = await Promise.all([
    query(
      `SELECT
         count(*) FILTER (WHERE status = 'completed')::int   AS completed,
         count(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
         count(*) FILTER (WHERE status = 'confirmed')::int   AS upcoming,
         count(*) FILTER (WHERE status = 'cancelled')::int   AS cancelled
       FROM bookings WHERE provider_id = $1`,
      [pro.id]
    ),
    query(
      `SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month,
         count(*) FILTER (WHERE status = 'completed')::int AS jobs,
         COALESCE(sum(${KEEP_SQL}) FILTER (WHERE status = 'completed'), 0)::int AS earnings
       FROM bookings
       WHERE provider_id = $1 AND created_at >= date_trunc('month', now()) - interval '5 months'
       GROUP BY 1 ORDER BY 1`,
      [pro.id]
    ),
    query(
      `SELECT
         COALESCE(sum(${KEEP_SQL}) FILTER (WHERE status = 'completed'), 0)::int AS earned,
         COALESCE(sum(${KEEP_SQL}) FILTER (WHERE status = 'completed' AND date_trunc('month', created_at) = date_trunc('month', now())), 0)::int AS this_month,
         COALESCE(sum(COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS platform_fees
       FROM bookings
       WHERE provider_id = $1`,
      [pro.id]
    ),
    query(
      `SELECT b.id, b.booking_code, b.slot_date, b.slot_time,
              b.total_price::int AS total_price, COALESCE(b.platform_fee, 0)::int AS platform_fee,
              b.created_at, s.name AS service_name,
              u.name AS customer_name, u.phone AS customer_phone,
              b.address, b.locality, b.notes, b.payment_method, b.payment_status,
              b.promo_code, b.discount_amount::int AS discount_amount
       FROM bookings b
       JOIN services s ON s.id = b.service_id
       LEFT JOIN users u ON u.id = b.user_id
       WHERE b.provider_id = $1 AND b.status = 'completed'
       ORDER BY b.created_at DESC, b.id DESC LIMIT 12`,
      [pro.id]
    ),
  ]);
  const withdrawals = await query(`SELECT COALESCE(sum(amount) FILTER (WHERE status IN ('paid','approved')), 0)::int AS withdrawn, COALESCE(sum(amount) FILTER (WHERE status IN ('requested','approved')), 0)::int AS pending_withdrawals FROM payouts WHERE provider_id = $1`, [pro.id]);
  const earned = money.rows[0].earned;
  res.json({
    profile: pro,
    ...agg.rows[0],
    earnings: earned,
    this_month: money.rows[0].this_month,
    platform_fees: money.rows[0].platform_fees,
    withdrawn: withdrawals.rows[0].withdrawn,
    pending_withdrawals: withdrawals.rows[0].pending_withdrawals,
    available_balance: earned - withdrawals.rows[0].withdrawn,
    byMonth: monthly.rows,
    job_history: history.rows,
  });
});

// Full earnings history as CSV — every completed job (no pagination), ready for
// spreadsheets/accounting. Numbers are raw INR so they can be summed.
api.get("/providers/me/earnings/export.csv", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const { rows } = await query(
    `SELECT b.booking_code, b.slot_date, b.slot_time,
            b.total_price::int AS total_price, COALESCE(b.platform_fee, 0)::int AS platform_fee,
            COALESCE(b.discount_amount, 0)::int AS discount_amount, b.created_at,
            s.name AS service_name,
            u.name AS customer_name, u.phone AS customer_phone,
            b.address, b.locality, b.payment_method, b.payment_status, b.promo_code
     FROM bookings b
     JOIN services s ON s.id = b.service_id
     LEFT JOIN users u ON u.id = b.user_id
     WHERE b.provider_id = $1 AND b.status = 'completed'
     ORDER BY b.created_at DESC, b.id DESC`,
    [pro.id]
  );
  const csv = toCsv(rows, [
    { label: "Booking Code", key: "booking_code" },
    { label: "Service", key: "service_name" },
    { label: "Date", key: "slot_date" },
    { label: "Slot", key: "slot_time" },
    { label: "Customer", key: "customer_name" },
    { label: "Phone", key: "customer_phone" },
    { label: "Address", key: "address" },
    { label: "Locality", key: "locality" },
    { label: "Gross (INR)", key: "total_price" },
    { label: "Promo Discount (INR)", key: "discount_amount" },
    { label: "Platform Fee (INR)", key: "platform_fee" },
    { label: "You Kept (INR)", value: (r) => Number(r.total_price) - Number(r.platform_fee) },
    { label: "Payment", key: "payment_method" },
    { label: "Payment Status", key: "payment_status" },
    { label: "Booked At", key: "created_at" },
  ]);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="ruralclap-earnings-${pro.id}.csv"`);
  res.send(csv);
});

// Job queue for the signed-in pro (upcoming first, then in-progress, then history)
api.get("/providers/me/bookings", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const { rows } = await query(
    `SELECT b.*, s.name AS service_name, s.slug AS service_slug, s.duration_minutes,
       c.name AS category_name, c.icon AS category_icon,
       u.name AS customer_name, u.phone AS customer_phone
     FROM bookings b
     JOIN services s ON s.id = b.service_id
     JOIN categories c ON c.id = s.category_id
     JOIN users u ON u.id = b.user_id
     WHERE b.provider_id = $1
     ORDER BY
       CASE b.status WHEN 'in_progress' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END,
       b.slot_date, b.slot_time`,
    [pro.id]
  );
  res.json(rows);
});

// Accept / start / complete a job from the pro side
api.post("/providers/me/bookings/:id/status", authRequired, async (req, res) => {
  const { status } = req.body || {};
  if (!["in_progress", "completed"].includes(status)) {
    return res.status(400).json({ error: "Status must be in_progress or completed." });
  }
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  if (pro.status === "suspended") {
    return res.status(403).json({ error: "Your profile is on hold — new job actions are paused. Contact the ruralClap Nashik team." });
  }
  const row = await query(
    `UPDATE bookings SET status = $1
     WHERE id = $2 AND provider_id = $3 AND status <> 'cancelled' AND status <> 'completed'
     RETURNING *`,
    [status, req.params.id, pro.id]
  );
  if (row.rowCount === 0) {
    return res.status(400).json({ error: "This job cannot be updated (it may be cancelled or already completed)." });
  }
  if (status === "completed") {
    await query(`UPDATE providers SET jobs_done = jobs_done + 1 WHERE id = $1`, [pro.id]);
  }
  // Customer alert: the visit is starting / finished. Fire-and-forget so a
  // slow messaging provider never delays the job action.
  const booking = row.rows[0];
  notifyCustomer(status === "in_progress" ? "job-started" : "job-completed", booking.id).catch(() => {});
  res.json({ booking });
});

// Customer reviews received by the signed-in pro.
api.get("/providers/me/reviews", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const { rows } = await query(
    `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS customer_name
     FROM reviews r
     JOIN users u ON u.id = r.user_id
     WHERE r.provider_id = $1
     ORDER BY r.created_at DESC`,
    [pro.id]
  );
  res.json(rows);
});

// Lightweight activity feed derived from the pro's bookings. Read state is
// persisted in provider_notification_reads (keyed by feed item id) so the
// unread badge survives a page refresh.
async function proNotificationItems(providerId) {
  const { rows } = await query(
    `SELECT b.id, b.status, b.slot_date, b.slot_time, b.created_at, s.name AS service_name
     FROM bookings b JOIN services s ON s.id = b.service_id
     WHERE b.provider_id = $1
     ORDER BY b.created_at DESC LIMIT 12`,
    [providerId]
  );
  const today = new Date().toISOString().slice(0, 10);
  const items = rows.map((b) => {
    if (b.status === "confirmed" && b.slot_date >= today) {
      return { id: `new-${b.id}`, booking_id: b.id, type: "job", title: "New job booked", body: `${b.service_name} on ${b.slot_date} at ${b.slot_time}.`, time: b.created_at, read: false };
    }
    if (b.status === "completed") {
      return { id: `done-${b.id}`, booking_id: b.id, type: "earnings", title: "Job completed", body: `${b.service_name} marked complete — payout credited to your balance.`, time: b.created_at, read: false };
    }
    return { id: `update-${b.id}`, booking_id: b.id, type: "info", title: "Booking updated", body: `${b.service_name} is now ${b.status.replace("_", " ")}.`, time: b.created_at, read: false };
  });
  return items.slice(0, 6);
}

api.get("/providers/me/notifications", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const items = await proNotificationItems(pro.id);
  if (items.length > 0) {
    const { rows } = await query(
      `SELECT notif_key FROM provider_notification_reads
       WHERE provider_id = $1 AND notif_key = ANY($2::text[])`,
      [pro.id, items.map((i) => i.id)]
    );
    const readKeys = new Set(rows.map((r) => r.notif_key));
    for (const item of items) item.read = readKeys.has(item.id);
  }
  res.json(items);
});

// Persist the pro's read state: mark everything currently in the feed as seen.
api.post("/providers/me/notifications/read", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const items = await proNotificationItems(pro.id);
  if (items.length > 0) {
    await query(
      `INSERT INTO provider_notification_reads (provider_id, notif_key)
       SELECT $1, unnest($2::text[])
       ON CONFLICT (provider_id, notif_key) DO NOTHING`,
      [pro.id, items.map((i) => i.id)]
    );
  }
  res.json({ ok: true });
});

// Pro updates their own profile, weekly availability and personal notes.
api.put("/providers/me/profile", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const { bio, locality, phone, experienceYears, proNotes, availability } = req.body || {};
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const avail = Array.isArray(availability)
    ? availability.filter((d) => days.includes(d))
    : pro.availability;
  const exp = Number(experienceYears);
  const row = await query(
    `UPDATE providers SET
       bio = COALESCE($1, bio),
       locality = COALESCE($2, locality),
       phone = COALESCE($3, phone),
       experience_years = CASE WHEN $4::int > 0 THEN $4::int ELSE experience_years END,
       pro_notes = COALESCE($5, pro_notes),
       availability = $6
     WHERE id = $7 RETURNING *`,
    [bio ?? null, locality ?? null, phone ?? null, Number.isFinite(exp) ? exp : 0, proNotes ?? null, avail, pro.id]
  );
  res.json({ profile: row.rows[0] });
});

// Pros choose which catalog services they offer (drives booking auto-match).
api.put("/providers/me/services", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  if (pro.status === "suspended") {
    return res.status(403).json({ error: "Your profile is on hold — service changes are paused. Contact the ruralClap Nashik team." });
  }
  const raw = Array.isArray(req.body?.serviceIds) ? req.body.serviceIds.map(Number).filter(Number.isInteger) : [];
  const uniq = [...new Set(raw)];
  if (uniq.length === 0) {
    return res.status(400).json({ error: "Select at least one service you offer." });
  }
  const valid = await query(`SELECT id FROM services WHERE id = ANY($1::int[]) AND active = TRUE`, [uniq]);
  if (valid.rowCount !== uniq.length) {
    return res.status(400).json({ error: "One or more services are not available in the catalog." });
  }
  const row = await query(`UPDATE providers SET service_ids = $1 WHERE id = $2 RETURNING id, service_ids`, [uniq, pro.id]);
  res.json({ service_ids: row.rows[0].service_ids });
});

// Pros draw the areas they serve on a map (GeoJSON polygons). Customers outside
// these areas are hard-blocked at booking time. Empty coverage = serves anywhere.
// Live localities with centre coordinates — powers the map-free "pick your
// areas" fallback in the pro panel (and keeps chips in sync with admin edits).
async function liveLocalitiesWithCoords() {
  const { rows } = await query(
    `SELECT name, lat, lng FROM localities
     WHERE active = TRUE AND lat IS NOT NULL AND lng IS NOT NULL
     ORDER BY sort_order, name`
  );
  return rows;
}

api.get("/providers/me/coverage", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const coverage = Array.isArray(pro.coverage_geo) ? pro.coverage_geo : [];
  res.json({
    coverage,
    service_areas: pro.service_areas ?? [],
    has_coverage: coverage.length > 0,
    localities: await liveLocalitiesWithCoords(),
  });
});

api.put("/providers/me/coverage", authRequired, coverageLimiter, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  if (pro.status === "suspended") {
    return res.status(403).json({ error: "Your profile is on hold — coverage changes are paused. Contact the ruralClap Nashik team." });
  }
  const check = validateCoverage(req.body?.coverage);
  if (!check.ok) return res.status(400).json({ error: check.error });
  const serviceAreas = await deriveServiceAreas(check.coverage);
  const row = await query(
    `UPDATE providers SET coverage_geo = $1, service_areas = $2 WHERE id = $3
     RETURNING coverage_geo, service_areas`,
    [JSON.stringify(check.coverage), serviceAreas, pro.id]
  );
  const saved = row.rows[0].coverage_geo ?? [];
  res.json({
    coverage: saved,
    service_areas: row.rows[0].service_areas ?? [],
    has_coverage: Array.isArray(saved) && saved.length > 0,
    localities: await liveLocalitiesWithCoords(),
  });
});

// Payout history + available balance for the signed-in pro.
api.get("/providers/me/payouts", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const [rows, pending] = await Promise.all([
    query(`SELECT * FROM payouts WHERE provider_id = $1 ORDER BY created_at DESC`, [pro.id]),
    query(
      `SELECT COALESCE(sum(amount) FILTER (WHERE status IN ('requested','approved')), 0)::int AS pending
       FROM payouts WHERE provider_id = $1`,
      [pro.id]
    ),
  ]);
  res.json({ payouts: rows.rows, pendingAmount: pending.rows[0].pending });
});

// Pros request a withdrawal from their available balance.
api.post("/providers/me/payouts", authRequired, payoutLimiter, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  if (pro.status === "suspended") {
    return res.status(403).json({ error: "Your profile is on hold — withdrawals are paused. Contact the ruralClap Nashik team." });
  }
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount < 100) {
    return res.status(400).json({ error: "Minimum withdrawal is ₹100." });
  }
  const rounded = Math.round(amount);
  const earned = await query(
    `SELECT COALESCE(sum(${KEEP_SQL}) FILTER (WHERE status = 'completed'), 0)::int AS earned
     FROM bookings WHERE provider_id = $1`,
    [pro.id]
  );
  const withdrawn = await query(
    `SELECT COALESCE(sum(amount) FILTER (WHERE status IN ('paid','approved')), 0)::int AS withdrawn
     FROM payouts WHERE provider_id = $1`,
    [pro.id]
  );
  const available = earned.rows[0].earned - withdrawn.rows[0].withdrawn;
  if (rounded > available) {
    return res.status(400).json({ error: `Withdrawal exceeds your available balance (${available} ₹).` });
  }
  const row = await query(
    `INSERT INTO payouts (provider_id, amount) VALUES ($1,$2) RETURNING *`,
    [pro.id, rounded]
  );
  res.status(201).json({ payout: row.rows[0] });
});

// Public professional profile — powers the /pro/:id page. Omits contact details
// and raw coverage polygons; photos load from /providers/:id/photos.
api.get("/providers/:id", async (req, res) => {
  const pid = Number(req.params.id);
  if (!Number.isInteger(pid)) return res.status(400).json({ error: "Invalid professional." });
  const { rows } = await query(
    `SELECT id, name, bio, experience_years, rating, reviews_count, verified,
            locality, service_ids, jobs_done, service_areas, coverage_geo
     FROM providers WHERE id = $1 AND status <> 'suspended'`,
    [pid]
  );
  if (rows.length === 0) return res.status(404).json({ error: "Professional not found." });
  const p = rows[0];
  const services = await query(
    `SELECT s.id, s.slug, s.name, s.name_marathi, s.price, s.unit, s.duration_minutes,
            c.name AS category_name, c.slug AS category_slug, c.icon AS category_icon,
            c.color AS category_color
     FROM services s JOIN categories c ON c.id = s.category_id
     WHERE s.id = ANY($1::int[]) AND s.active = TRUE AND c.active = TRUE
     ORDER BY s.popular DESC, s.sort_order, s.id`,
    [p.service_ids]
  );
  const { coverage_geo, ...rest } = p;
  res.json({
    ...rest,
    has_coverage: Array.isArray(coverage_geo) && coverage_geo.length > 0,
    // Drawn service-area polygons — displayed on the public profile page map.
    coverage: coverage_geo,
    services: services.rows,
  });
});

/* ---------- work gallery (before/after photos) ----------
 * Photos are optimized on the client (cropped, ≤1600px JPEG ~200-400KB) before
 * upload, so rows stay small and are stored as bytea in Postgres — no external
 * storage dependency. The raw image body rides in as image/* (bypassing the
 * global JSON parser), validated here by magic bytes, kind and size.
 */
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

// The pro's own gallery metadata (drive the profile editor). Registered before
// the public /:id routes so "me" is never captured by the :id parameter.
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
