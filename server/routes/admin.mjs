// Admin console: platform stats, earnings analytics, commission settings,
// provider directory, booking management and payout approvals.
import { pool, query } from "../db.mjs";
import { authRequired, requireRole } from "../auth.mjs";
import { paymentsEnabled, razorpay } from "../payments.mjs";
import { createRouter } from "./wrap.mjs";
import { payoutLimiter, refundLimiter } from "../lib/ratelimit.mjs";

const api = createRouter();

function slugify(s) {
  return String(s)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "service";
}

/* ---------- admin dashboard ---------- */

api.get("/admin/stats", authRequired, requireRole("admin"), async (_req, res) => {
  const { rows } = await query(`
    SELECT
      (SELECT count(*) FROM users)::int AS users,
      (SELECT count(*) FROM providers)::int AS providers,
      (SELECT count(*) FROM providers WHERE verified = false)::int AS pending_providers,
      (SELECT count(*) FROM providers WHERE status = 'suspended')::int AS suspended_providers,
      (SELECT count(*) FROM bookings)::int AS bookings,
      (SELECT count(*) FROM bookings WHERE status = 'confirmed')::int AS confirmed,
      (SELECT count(*) FROM bookings WHERE status = 'in_progress')::int AS in_progress,
      (SELECT count(*) FROM bookings WHERE status = 'completed')::int AS completed,
      (SELECT count(*) FROM bookings WHERE status = 'cancelled')::int AS cancelled,
      (SELECT COALESCE(sum(total_price), 0) FROM bookings WHERE status = 'completed')::int AS revenue,
      (SELECT COALESCE(round(avg(rating), 1), 0)::float FROM providers) AS avg_rating
  `);
  res.json(rows[0]);
});

// Platform earnings & commission analytics.
api.get("/admin/earnings", authRequired, requireRole("admin"), async (_req, res) => {
  const [ov, cat, mon, pros] = await Promise.all([
    query(`SELECT
      COALESCE(sum(total_price) FILTER (WHERE status = 'completed'), 0)::int AS gross_revenue,
      COALESCE(sum(COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS platform_earnings,
      COALESCE(sum(total_price - COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS pro_payouts,
      COALESCE(sum(total_price) FILTER (WHERE payment_status = 'paid'), 0)::int AS online_collected,
      COALESCE(sum(total_price) FILTER (WHERE payment_status = 'refunded'), 0)::int AS refunded_amount,
      COALESCE(sum(total_price) FILTER (WHERE payment_status = 'pending'), 0)::int AS pending_amount,
      count(*) FILTER (WHERE payment_status = 'paid')::int AS paid_bookings,
      count(*) FILTER (WHERE payment_status = 'refunded')::int AS refunded_bookings,
      count(*) FILTER (WHERE payment_status = 'pending')::int AS pending_payments
    FROM bookings`),
    query(`SELECT c.name AS category,
      count(b.id)::int AS bookings,
      COALESCE(sum(b.total_price) FILTER (WHERE b.status = 'completed'), 0)::int AS gross,
      COALESCE(sum(COALESCE(b.platform_fee, 0)) FILTER (WHERE b.status = 'completed'), 0)::int AS fees,
      COALESCE(sum(b.total_price - COALESCE(b.platform_fee, 0)) FILTER (WHERE b.status = 'completed'), 0)::int AS payout
     FROM bookings b
     JOIN services s ON s.id = b.service_id
     JOIN categories c ON c.id = s.category_id
     GROUP BY c.name
     ORDER BY gross DESC`),
    query(`SELECT to_char(date_trunc('month', b.created_at), 'YYYY-MM') AS month,
      count(*)::int AS bookings,
      COALESCE(sum(b.total_price) FILTER (WHERE b.status = 'completed'), 0)::int AS gross,
      COALESCE(sum(COALESCE(b.platform_fee, 0)) FILTER (WHERE b.status = 'completed'), 0)::int AS fees
     FROM bookings b
     WHERE b.created_at >= date_trunc('month', now()) - interval '5 months'
     GROUP BY 1 ORDER BY 1`),
    query(`SELECT p.name, p.verified, p.locality,
      count(b.id)::int AS jobs,
      COALESCE(sum(b.total_price) FILTER (WHERE b.status = 'completed'), 0)::int AS gross,
      COALESCE(sum(COALESCE(b.platform_fee, 0)) FILTER (WHERE b.status = 'completed'), 0)::int AS fees
     FROM providers p
     LEFT JOIN bookings b ON b.provider_id = p.id
     GROUP BY p.id
     ORDER BY gross DESC
     LIMIT 5`),
  ]);
  res.json({ overview: ov.rows[0], byCategory: cat.rows, byMonth: mon.rows, topPros: pros.rows });
});

// Service catalogue with commission rates (admin settings UI).
api.get("/admin/services", authRequired, requireRole("admin"), async (_req, res) => {
  const { rows } = await query(
    `SELECT s.id, s.slug, s.name, s.name_marathi, s.description, s.price, s.unit,
       s.duration_minutes, s.popular, s.active, s.commission_percent::float AS commission_percent,
       s.category_id, c.name AS category_name, c.slug AS category_slug
     FROM services s
     JOIN categories c ON c.id = s.category_id
     ORDER BY c.sort_order, s.sort_order, s.id`
  );
  res.json(rows);
});

// Create a service in the catalog (auto-generates a unique slug).
api.post("/admin/services", authRequired, requireRole("admin"), async (req, res) => {
  const { name, nameMarathi, categoryId, price, unit, durationMinutes, popular, description, commissionPercent } = req.body || {};
  const catId = Number(categoryId);
  const pr = Number(price);
  const dur = Number(durationMinutes);
  if (!name || !String(name).trim() || !Number.isInteger(catId) || !Number.isFinite(pr) || pr <= 0 || !Number.isInteger(dur) || dur < 15 || dur > 600) {
    return res.status(400).json({ error: "Name, category, a valid price (₹1+) and duration (15–600 min) are required." });
  }
  const cat = await query(`SELECT id FROM categories WHERE id = $1 AND active = TRUE`, [catId]);
  if (cat.rowCount === 0) return res.status(404).json({ error: "Category not found or deactivated" });

  const base = slugify(name);
  let slug = base;
  for (let i = 2; ; i++) {
    const clash = await query(`SELECT id FROM services WHERE slug = $1`, [slug]);
    if (clash.rowCount === 0) break;
    slug = `${base}-${i}`;
  }
  const pct = Number.isFinite(Number(commissionPercent)) ? Math.min(Math.max(Math.round(Number(commissionPercent) * 10) / 10, 0), 50) : 15;
  const row = await query(
    `INSERT INTO services (category_id, slug, name, name_marathi, description, price, unit, duration_minutes, popular, commission_percent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [catId, slug, String(name).trim(), nameMarathi || null, description || null, Math.round(pr), unit || "per visit", dur, popular === true, pct]
  );
  res.status(201).json({ service: row.rows[0] });
});

// Update a service's catalog fields (slug is immutable — it's in public URLs).
api.put("/admin/services/:id", authRequired, requireRole("admin"), async (req, res) => {
  const { name, nameMarathi, categoryId, price, unit, durationMinutes, popular, description } = req.body || {};
  const cur = await query(`SELECT * FROM services WHERE id = $1`, [req.params.id]);
  if (cur.rowCount === 0) return res.status(404).json({ error: "Service not found" });
  const s = cur.rows[0];
  const pr = price === undefined ? s.price : Number(price);
  const dur = durationMinutes === undefined ? s.duration_minutes : Number(durationMinutes);
  const catId = categoryId === undefined ? s.category_id : Number(categoryId);
  if (!Number.isFinite(pr) || pr <= 0 || !Number.isInteger(dur) || dur < 15 || dur > 600 || !Number.isInteger(catId)) {
    return res.status(400).json({ error: "Price, duration (15–600 min) and category must be valid." });
  }
  const cat = await query(`SELECT id FROM categories WHERE id = $1 AND active = TRUE`, [catId]);
  if (cat.rowCount === 0) return res.status(404).json({ error: "Category not found or deactivated" });
  const row = await query(
    `UPDATE services SET
       name = COALESCE($1, name),
       name_marathi = COALESCE($2, name_marathi),
       description = COALESCE($3, description),
       price = $4, unit = COALESCE($5, unit), duration_minutes = $6,
       popular = $7, category_id = $8
     WHERE id = $9 RETURNING *`,
    [name ? String(name).trim() : null, nameMarathi ?? null, description ?? null, Math.round(pr), unit ?? null, dur, popular === true, catId, req.params.id]
  );
  res.json({ service: row.rows[0] });
});

// Deactivate / reactivate a service. Deactivation hides it from the catalog and
// new bookings, but existing bookings (which snapshot price/fee) stay untouched.
api.post("/admin/services/:id/active", authRequired, requireRole("admin"), async (req, res) => {
  const active = req.body?.active === true;
  if (active) {
    // A service can only rejoin the catalog if its master category is live too.
    const check = await query(
      `SELECT s.id FROM services s JOIN categories c ON c.id = s.category_id
       WHERE s.id = $1 AND c.active = TRUE`,
      [req.params.id]
    );
    if (check.rowCount === 0) {
      const exists = await query(`SELECT id FROM services WHERE id = $1`, [req.params.id]);
      if (exists.rowCount === 0) return res.status(404).json({ error: "Service not found" });
      return res.status(400).json({ error: "This service's master category is deactivated — reactivate it from Master services first." });
    }
  }
  const row = await query(`UPDATE services SET active = $1 WHERE id = $2 RETURNING id, active`, [active, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Service not found" });
  res.json({ service: row.rows[0] });
});

// Set a service's commission % (applies to new bookings; existing fees stay frozen).
api.post("/admin/services/:id/commission", authRequired, requireRole("admin"), async (req, res) => {
  const pct = Number(req.body?.commissionPercent);
  if (!Number.isFinite(pct) || pct < 0 || pct > 50) {
    return res.status(400).json({ error: "Commission must be between 0 and 50%." });
  }
  const rounded = Math.round(pct * 10) / 10;
  const row = await query(`UPDATE services SET commission_percent = $1 WHERE id = $2 RETURNING id, commission_percent`, [rounded, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Service not found" });
  res.json({ service: row.rows[0] });
});

/* ---------- master services (categories) ---------- */

// Full master-service list (incl. deactivated) with active-service counts for admins.
api.get("/admin/categories", authRequired, requireRole("admin"), async (_req, res) => {
  const { rows } = await query(
    `SELECT c.*,
       (SELECT count(*) FROM services s WHERE s.category_id = c.id AND s.active = TRUE)::int AS service_count,
       (SELECT min(price) FROM services s WHERE s.category_id = c.id AND s.active = TRUE)::int AS starting_price
     FROM categories c
     ORDER BY c.sort_order, c.id`
  );
  res.json(rows);
});

// Create a master service (category); slug is auto-generated and unique.
api.post("/admin/categories", authRequired, requireRole("admin"), async (req, res) => {
  const { name, nameMarathi, tagline, icon, color, keywords, sortOrder } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: "A master service name is required." });
  }
  const base = slugify(name);
  let slug = base;
  for (let i = 2; ; i++) {
    const clash = await query(`SELECT id FROM categories WHERE slug = $1`, [slug]);
    if (clash.rowCount === 0) break;
    slug = `${base}-${i}`;
  }
  const row = await query(
    `INSERT INTO categories (slug, name, name_marathi, tagline, icon, color, keywords, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [slug, String(name).trim(), nameMarathi || null, tagline || null, icon || null, color || null, String(keywords || ""), Number(sortOrder) || 0]
  );
  res.status(201).json({ category: row.rows[0] });
});

// Update a master service's fields (slug is immutable — it's in public URLs).
api.put("/admin/categories/:id", authRequired, requireRole("admin"), async (req, res) => {
  const { name, nameMarathi, tagline, icon, color, keywords, sortOrder } = req.body || {};
  const cur = await query(`SELECT * FROM categories WHERE id = $1`, [req.params.id]);
  if (cur.rowCount === 0) return res.status(404).json({ error: "Master service not found" });
  if (name !== undefined && !String(name).trim()) {
    return res.status(400).json({ error: "Master service name cannot be empty." });
  }
  const c = cur.rows[0];
  const row = await query(
    `UPDATE categories SET
       name = $1, name_marathi = $2, tagline = $3, icon = $4, color = $5, keywords = $6, sort_order = $7
     WHERE id = $8 RETURNING *`,
    [
      name === undefined ? c.name : String(name).trim(),
      nameMarathi === undefined ? c.name_marathi : (nameMarathi || null),
      tagline === undefined ? c.tagline : (tagline || null),
      icon === undefined ? c.icon : (icon || null),
      color === undefined ? c.color : (color || null),
      keywords === undefined ? c.keywords : String(keywords || ""),
      sortOrder === undefined ? c.sort_order : Number(sortOrder),
      req.params.id,
    ]
  );
  res.json({ category: row.rows[0] });
});

// Deactivate a master service — its active services are taken off the catalog too.
// Reactivating only brings the master back; its services stay off (explicit choice).
api.post("/admin/categories/:id/active", authRequired, requireRole("admin"), async (req, res) => {
  const active = req.body?.active === true;
  const cur = await query(`SELECT id FROM categories WHERE id = $1`, [req.params.id]);
  if (cur.rowCount === 0) return res.status(404).json({ error: "Master service not found" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const off = active
      ? { rowCount: 0 }
      : await client.query(`UPDATE services SET active = FALSE WHERE category_id = $1 AND active = TRUE`, [req.params.id]);
    const row = await client.query(`UPDATE categories SET active = $1 WHERE id = $2 RETURNING id, active`, [active, req.params.id]);
    await client.query("COMMIT");
    res.json({ category: row.rows[0], services_deactivated: off.rowCount });
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
});

/* ---------- locations (service areas) ---------- */

// Full locality list (incl. deactivated) for the admin console.
api.get("/admin/localities", authRequired, requireRole("admin"), async (_req, res) => {
  const { rows } = await query(`SELECT * FROM localities ORDER BY sort_order, id`);
  res.json(rows);
});

// Centre coordinates let the server resolve a locality to a map point for pro
// coverage enforcement. Empty string / invalid numbers clear the value.
const coordOrNull = (v, cur = null) => {
  if (v === undefined) return cur;
  if (v === null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// Add a service area to the coverage list.
api.post("/admin/localities", authRequired, requireRole("admin"), async (req, res) => {
  const { name, pincode, sortOrder, lat, lng } = req.body || {};
  const clean = name !== undefined ? String(name).trim() : "";
  if (!clean) return res.status(400).json({ error: "A locality name is required." });
  const clash = await query(`SELECT id FROM localities WHERE name ILIKE $1`, [clean]);
  if (clash.rowCount > 0) return res.status(400).json({ error: `"${clean}" is already in the coverage list.` });
  const row = await query(
    `INSERT INTO localities (name, pincode, sort_order, lat, lng) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [clean, pincode ? String(pincode).trim() : null, Number(sortOrder) || 0, coordOrNull(lat), coordOrNull(lng)]
  );
  res.status(201).json({ locality: row.rows[0] });
});

// Update a locality's name / pincode / sort order / coordinates.
api.put("/admin/localities/:id", authRequired, requireRole("admin"), async (req, res) => {
  const { name, pincode, sortOrder, lat, lng } = req.body || {};
  const cur = await query(`SELECT * FROM localities WHERE id = $1`, [req.params.id]);
  if (cur.rowCount === 0) return res.status(404).json({ error: "Locality not found" });
  const clean = name !== undefined ? String(name).trim() : cur.rows[0].name;
  if (!clean) return res.status(400).json({ error: "Locality name cannot be empty." });
  if (name !== undefined) {
    const clash = await query(`SELECT id FROM localities WHERE name ILIKE $1 AND id <> $2`, [clean, req.params.id]);
    if (clash.rowCount > 0) return res.status(400).json({ error: `"${clean}" is already in the coverage list.` });
  }
  const l = cur.rows[0];
  const row = await query(
    `UPDATE localities SET name = $1, pincode = $2, sort_order = $3, lat = $4, lng = $5 WHERE id = $6 RETURNING *`,
    [
      clean,
      pincode === undefined ? l.pincode : (String(pincode).trim() || null),
      sortOrder === undefined ? l.sort_order : Number(sortOrder),
      coordOrNull(lat, l.lat),
      coordOrNull(lng, l.lng),
      req.params.id,
    ]
  );
  res.json({ locality: row.rows[0] });
});

// Deactivate / reactivate a locality. Deactivating hides it from the public
// /localities & /meta endpoints and the booking dropdown; existing bookings
// keep their stored locality text — nothing breaks.
api.post("/admin/localities/:id/active", authRequired, requireRole("admin"), async (req, res) => {
  const active = req.body?.active === true;
  const cur = await query(`SELECT id FROM localities WHERE id = $1`, [req.params.id]);
  if (cur.rowCount === 0) return res.status(404).json({ error: "Locality not found" });
  const row = await query(
    `UPDATE localities SET active = $1 WHERE id = $2 RETURNING id, active`,
    [active, req.params.id]
  );
  res.json({ locality: row.rows[0] });
});

// Full provider directory: ?status=pending | active | suspended | verified | all, plus ?q= search.
// Includes per-pro job & earnings aggregates, category names and pro panel extras.
api.get("/admin/providers", authRequired, requireRole("admin"), async (req, res) => {
  const { status, q } = req.query;
  const params = [];
  let where = "1=1";
  if (status === "pending") where = "p.verified = false";
  else if (status === "active") where = "p.verified = true AND p.status = 'active'";
  else if (status === "suspended") where = "p.status = 'suspended'";
  else if (status === "verified") where = "p.verified = true"; // legacy alias
  if (q) {
    params.push(`%${q}%`);
    where += ` AND (p.name ILIKE $${params.length} OR p.phone ILIKE $${params.length} OR p.locality ILIKE $${params.length} OR u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`;
  }
  const { rows } = await query(
    `SELECT p.*, u.name AS user_name, u.email AS user_email,
       count(b.id)::int AS total_jobs,
       COALESCE(sum(b.total_price) FILTER (WHERE b.status = 'completed'), 0)::int AS earned,
       COALESCE((
         SELECT ARRAY_AGG(c2.name ORDER BY c2.sort_order, c2.id)
         FROM categories c2
         WHERE c2.id IN (SELECT s2.category_id FROM services s2 WHERE s2.id = ANY(p.service_ids))
       ), '{}') AS category_names
     FROM providers p
     LEFT JOIN users u ON u.id = p.user_id
     LEFT JOIN bookings b ON b.provider_id = p.id
     WHERE ${where}
     GROUP BY p.id, u.id
     ORDER BY
       CASE WHEN p.verified = false THEN 0 WHEN p.status = 'suspended' THEN 2 ELSE 1 END,
       p.created_at DESC, p.id DESC`,
    params
  );
  res.json(rows);
});

// Hold (suspend) or release (activate) a professional.
api.post("/admin/providers/:id/status", authRequired, requireRole("admin"), async (req, res) => {
  const { status } = req.body || {};
  if (!["active", "suspended"].includes(status)) {
    return res.status(400).json({ error: "Status must be active or suspended." });
  }
  const row = await query(`UPDATE providers SET status = $1 WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Provider not found" });
  res.json({ provider: row.rows[0] });
});

api.post("/admin/providers/:id/verify", authRequired, requireRole("admin"), async (req, res) => {
  const { verified } = req.body || {};
  const isVerified = verified !== false;
  const row = await query(`UPDATE providers SET verified = $1 WHERE id = $2 RETURNING *`, [isVerified, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Provider not found" });
  const p = row.rows[0];
  // If the applicant linked a user account, promote it to the professional role on approval.
  if (p.user_id && isVerified) {
    await query(`UPDATE users SET role = 'professional' WHERE id = $1 AND role = 'customer'`, [p.user_id]);
  }
  res.json({ provider: p });
});

// ?status=confirmed | in_progress | completed | cancelled | all
api.get("/admin/bookings", authRequired, requireRole("admin"), async (req, res) => {
  const { status } = req.query;
  const params = [];
  let where = "1=1";
  if (status) {
    params.push(status);
    where = `b.status = $1`;
  }
  const { rows } = await query(
    `SELECT b.*, s.name AS service_name, s.slug AS service_slug,
       c.name AS category_name, c.icon AS category_icon,
       p.name AS provider_name, p.rating AS provider_rating, p.locality AS provider_locality,
       u.name AS customer_name, u.phone AS customer_phone
     FROM bookings b
     JOIN services s ON s.id = b.service_id
     JOIN categories c ON c.id = s.category_id
     LEFT JOIN providers p ON p.id = b.provider_id
     JOIN users u ON u.id = b.user_id
     WHERE ${where}
     ORDER BY b.created_at DESC`,
    params
  );
  res.json(rows);
});

api.post("/admin/bookings/:id/status", authRequired, requireRole("admin"), async (req, res) => {
  const { status } = req.body || {};
  if (!["confirmed", "in_progress", "completed", "cancelled"].includes(status)) {
    return res.status(400).json({ error: "Invalid status." });
  }
  const row = await query(`UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  res.json({ booking: row.rows[0] });
});

// Payout requests queue: admin sees who is asking for money, approves or rejects.
api.get("/admin/payouts", authRequired, requireRole("admin"), async (req, res) => {
  const { status } = req.query;
  const params = [];
  let where = "1=1";
  if (status) {
    params.push(status);
    where = `p.status = $1`;
  }
  const { rows } = await query(
    `SELECT p.*, pr.name AS provider_name, pr.locality AS provider_locality, pr.phone AS provider_phone,
       pr.user_id AS provider_user_id
     FROM payouts p
     JOIN providers pr ON pr.id = p.provider_id
     WHERE ${where}
     ORDER BY p.created_at DESC`,
    params
  );
  res.json(rows);
});

// Approve / reject / mark-paid a payout request.
api.post("/admin/payouts/:id/status", authRequired, requireRole("admin"), payoutLimiter, async (req, res) => {
  const { status, note } = req.body || {};
  if (!["approved", "paid", "rejected"].includes(status)) {
    return res.status(400).json({ error: "Status must be approved, paid or rejected." });
  }
  const row = await query(
    `UPDATE payouts SET status = $1, admin_note = COALESCE($2, admin_note), processed_at = now()
     WHERE id = $3 AND status <> 'rejected' RETURNING *`,
    [status, note || null, req.params.id]
  );
  if (row.rowCount === 0) return res.status(404).json({ error: "Payout not found or already rejected." });
  res.json({ payout: row.rows[0] });
});

// Reconcile payments from the admin side (mark paid / refund / reset).
api.post("/admin/bookings/:id/payment", authRequired, requireRole("admin"), async (req, res) => {
  const { status } = req.body || {};
  if (!["pending", "paid", "failed", "refunded"].includes(status)) {
    return res.status(400).json({ error: "Payment status must be pending, paid, failed or refunded." });
  }
  const row = await query(`UPDATE bookings SET payment_status = $1 WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  res.json({ booking: row.rows[0] });
});

// Issue a real Razorpay refund for an online-paid booking (full amount back to the customer).
api.post("/admin/bookings/:id/refund", authRequired, requireRole("admin"), refundLimiter, async (req, res) => {
  const found = await query(`SELECT * FROM bookings WHERE id = $1`, [req.params.id]);
  if (found.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  const b = found.rows[0];
  if (b.refund_id || b.payment_status === "refunded") {
    return res.status(409).json({ error: "This booking is already refunded." });
  }
  if (b.payment_status !== "paid") {
    return res.status(400).json({ error: "Only paid bookings can be refunded." });
  }
  if (b.payment_method !== "card" || !b.razorpay_payment_id) {
    return res.status(400).json({
      error: "This booking has no Razorpay payment to refund — pay-after-service bookings are settled offline.",
    });
  }
  if (!paymentsEnabled()) {
    return res.status(503).json({
      error:
        "Razorpay is not configured on this server, so a real refund cannot be issued. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or mark the payment manually.",
    });
  }
  let refund;
  try {
    refund = await razorpay().payments.refund(b.razorpay_payment_id, {
      amount: b.total_price * 100, // paise
      notes: { booking_id: String(b.id), booking_code: b.booking_code, reason: "Admin refund" },
    });
  } catch (e) {
    console.error("[ruralclap] razorpay refund failed:", e?.error?.description || e.message);
    return res.status(502).json({
      error: `Refund failed at the gateway: ${e?.error?.description || "please try again in a moment."}`,
    });
  }
  const updated = await query(
    `UPDATE bookings SET payment_status = 'refunded', refund_id = $1, refunded_at = now() WHERE id = $2 RETURNING *`,
    [refund.id, b.id]
  );
  res.json({ booking: updated.rows[0], refund: { id: refund.id, status: refund.status } });
});

export default api;
