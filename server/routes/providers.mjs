// Partner applications + the professional dashboard (job queue, stats, reviews,
// profile, notifications and payout requests).
import { query } from "../db.mjs";
import { authRequired, verifyToken } from "../auth.mjs";
import { createRouter } from "./wrap.mjs";
import { deriveServiceAreas, validateCoverage } from "../lib/geo.mjs";
import { applyLimiter, coverageLimiter, payoutLimiter } from "../lib/ratelimit.mjs";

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
  const [agg, monthly, money] = await Promise.all([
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
         COALESCE(sum(total_price - COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS earnings
       FROM bookings
       WHERE provider_id = $1 AND created_at >= date_trunc('month', now()) - interval '5 months'
       GROUP BY 1 ORDER BY 1`,
      [pro.id]
    ),
    query(
      `SELECT
         COALESCE(sum(total_price - COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS earned,
         COALESCE(sum(total_price - COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed' AND date_trunc('month', created_at) = date_trunc('month', now())), 0)::int AS this_month,
         COALESCE(sum(COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS platform_fees
       FROM bookings
       WHERE provider_id = $1`,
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
  });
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
  res.json({ booking: row.rows[0] });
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

// Lightweight activity feed derived from the pro's bookings (no extra tables).
api.get("/providers/me/notifications", authRequired, async (req, res) => {
  const pro = await resolveProviderForUser(req);
  if (!pro) return res.status(404).json({ error: "No professional profile linked to this account yet." });
  const { rows } = await query(
    `SELECT b.id, b.status, b.slot_date, b.slot_time, b.created_at, s.name AS service_name
     FROM bookings b JOIN services s ON s.id = b.service_id
     WHERE b.provider_id = $1
     ORDER BY b.created_at DESC LIMIT 12`,
    [pro.id]
  );
  const items = rows.map((b) => {
    const today = new Date().toISOString().slice(0, 10);
    if (b.status === "confirmed" && b.slot_date >= today) {
      return { id: `new-${b.id}`, type: "job", title: "New job booked", body: `${b.service_name} on ${b.slot_date} at ${b.slot_time}.`, time: b.created_at, read: false };
    }
    if (b.status === "completed") {
      return { id: `done-${b.id}`, type: "earnings", title: "Job completed", body: `${b.service_name} marked complete — payout credited to your balance.`, time: b.created_at, read: false };
    }
    return { id: `update-${b.id}`, type: "info", title: "Booking updated", body: `${b.service_name} is now ${b.status.replace("_", " ")}.`, time: b.created_at, read: false };
  });
  res.json(items.slice(0, 6));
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
    `SELECT COALESCE(sum(total_price - COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS earned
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

export default api;
