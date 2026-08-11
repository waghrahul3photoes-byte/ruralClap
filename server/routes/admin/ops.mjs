// Admin console — operations: provider directory & commission overrides,
// booking management (status + payment reconciliation + refunds) and payout
// approvals. All routes are admin-only.
import { query } from "../../db.mjs";
import { createRouter } from "../wrap.mjs";
import { paymentsEnabled, razorpay } from "../../payments.mjs";
import { payoutLimiter, refundLimiter } from "../../lib/ratelimit.mjs";
import { notifyCustomer } from "../../lib/notify.mjs";
import { sanitizeBooking } from "../../lib/otp.mjs";

// Mounted at /admin in api.mjs, behind a single authRequired + requireRole
// guard — these handlers never repeat the admin check.
const api = createRouter();

/* ---------- provider directory ---------- */

// Full provider directory: ?status=pending | active | suspended | verified | all, plus ?q= search.
// Includes per-pro job & earnings aggregates, category names and pro panel extras.
api.get("/providers", async (req, res) => {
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
       ), '{}') AS category_names,
       COALESCE((
         SELECT COUNT(*)::int FROM provider_photos ph WHERE ph.provider_id = p.id
       ), 0) AS photo_count,
       (
         SELECT ph2.id FROM provider_photos ph2
         WHERE ph2.provider_id = p.id
         ORDER BY ph2.created_at DESC, ph2.id DESC LIMIT 1
       ) AS latest_photo_id
     FROM providers p
     LEFT JOIN users u ON u.id = p.user_id
     LEFT JOIN bookings b ON b.provider_id = p.id
     WHERE ${where}
     GROUP BY p.id, u.id
     ORDER BY
       CASE WHEN p.verified = false THEN 0 WHEN p.status = 'suspended' THEN 2 ELSE 1 END,
       p.created_at DESC, p.id DESC
     -- Payload safety valve: the client pages this list, so cap what we ship.
     LIMIT 500`,
    params
  );
  res.json(rows);
});

// Per-pro commission override: set a fixed % (0-50) or clear it (null) so the
// professional inherits the per-service default again. Applies to new bookings.
api.post("/providers/:id/commission", async (req, res) => {
  const raw = req.body?.commissionPercent;
  const cleared = raw === null || raw === undefined || raw === "";
  const val = cleared ? null : Number(raw);
  if (val !== null && (!Number.isFinite(val) || val < 0 || val > 50)) {
    return res.status(400).json({
      error: "Commission must be between 0 and 50% — or leave it empty to inherit the service default.",
    });
  }
  const rounded = val === null ? null : Math.round(val * 10) / 10;
  const row = await query(
    `UPDATE providers SET commission_percent = $1 WHERE id = $2 RETURNING id, name, commission_percent`,
    [rounded, req.params.id]
  );
  if (row.rowCount === 0) return res.status(404).json({ error: "Provider not found" });
  res.json({ provider: row.rows[0] });
});

// Hold (suspend) or release (activate) a professional.
api.post("/providers/:id/status", async (req, res) => {
  const { status } = req.body || {};
  if (!["active", "suspended"].includes(status)) {
    return res.status(400).json({ error: "Status must be active or suspended." });
  }
  const row = await query(`UPDATE providers SET status = $1 WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Provider not found" });
  res.json({ provider: row.rows[0] });
});

api.post("/providers/:id/verify", async (req, res) => {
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

/* ---------- booking management ---------- */

// ?status=confirmed | in_progress | completed | cancelled | all
api.get("/bookings", async (req, res) => {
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
     ORDER BY b.created_at DESC
     -- Payload safety valve: the client pages this list, so cap what we ship.
     LIMIT 500`,
    params
  );
  // OTP internals (hash, attempt counters) never leave the API.
  res.json(rows.map(sanitizeBooking));
});

api.post("/bookings/:id/status", async (req, res) => {
  const { status } = req.body || {};
  if (!["confirmed", "in_progress", "completed", "cancelled"].includes(status)) {
    return res.status(400).json({ error: "Invalid status." });
  }
  const row = await query(`UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  res.json({ booking: row.rows[0] });
});

// Reconcile payments from the admin side (mark paid / refund / reset).
api.post("/bookings/:id/payment", async (req, res) => {
  const { status } = req.body || {};
  if (!["pending", "paid", "failed", "refunded"].includes(status)) {
    return res.status(400).json({ error: "Payment status must be pending, paid, failed or refunded." });
  }
  const row = await query(`UPDATE bookings SET payment_status = $1 WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  // Receipt alert when a payment is collected (online or COD at the door).
  if (status === "paid") {
    notifyCustomer("payment-receipt", row.rows[0].id, { paid_online: false }).catch(() => {});
  }
  res.json({ booking: row.rows[0] });
});

// Issue a real Razorpay refund for an online-paid booking (full amount back to the customer).
api.post("/bookings/:id/refund", refundLimiter, async (req, res) => {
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

/* ---------- payout approvals ---------- */

// Payout requests queue: admin sees who is asking for money, approves or rejects.
api.get("/payouts", async (req, res) => {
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
     ORDER BY p.created_at DESC
     -- Payload safety valve: the client pages this list, so cap what we ship.
     LIMIT 300`,
    params
  );
  res.json(rows);
});

// Approve / reject / mark-paid a payout request.
api.post("/payouts/:id/status", payoutLimiter, async (req, res) => {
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

export default api;
