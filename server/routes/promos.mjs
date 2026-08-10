// Promo codes: admin CRUD, customer-facing validation, and the shared discount
// engine that bookings.mjs uses at booking creation. Codes are stored
// uppercase; a booking snapshots the code + discount for its history.
import { query } from "../db.mjs";
import { authRequired, requireRole } from "../auth.mjs";
import { createRouter } from "./wrap.mjs";
import { promoLimiter } from "../lib/ratelimit.mjs";

const api = createRouter();

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Validate a code for a user against an order amount and compute the discount.
 * Returns { ok: true, promo, discount } or { ok: false, message }.
 * This is a pure check — no usage is recorded here. Booking creation calls it,
 * then records the usage only after the booking insert actually succeeds, so a
 * raced or failed booking never burns a redemption.
 */
export async function applyPromo(codeRaw, userId, amount) {
  const code = String(codeRaw || "").trim().toUpperCase();
  if (!code) return { ok: false, message: "Enter a promo code." };
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return { ok: false, message: "Invalid booking amount." };

  const { rows } = await query(`SELECT * FROM promo_codes WHERE code = $1`, [code]);
  if (rows.length === 0) return { ok: false, message: "That promo code doesn't exist." };
  const p = rows[0];
  if (!p.active) return { ok: false, message: "That promo code is no longer active." };
  if (p.valid_until && String(p.valid_until).slice(0, 10) < today()) {
    return { ok: false, message: "That promo code has expired." };
  }
  if (p.valid_from && String(p.valid_from).slice(0, 10) > today()) {
    return { ok: false, message: "That promo code isn't active yet." };
  }
  const min = Number(p.min_booking_value || 0);
  if (amt < min) {
    return { ok: false, message: `This code needs a minimum booking of \u20B9${Math.round(min)}.` };
  }
  if (p.usage_limit !== null && Number(p.used_count) >= Number(p.usage_limit)) {
    return { ok: false, message: "This promo code has hit its usage limit." };
  }
  if (userId) {
    const used = await query(
      `SELECT count(*)::int AS n FROM promo_usages WHERE promo_id = $1 AND user_id = $2`,
      [p.id, userId]
    );
    if (Number(p.per_user_limit) > 0 && used.rows[0].n >= Number(p.per_user_limit)) {
      return { ok: false, message: "You've already used this promo code." };
    }
  }

  let discount =
    p.kind === "flat"
      ? Math.round(Number(p.value))
      : Math.round((amt * Number(p.value)) / 100);
  if (p.max_discount !== null) discount = Math.min(discount, Math.round(Number(p.max_discount)));
  discount = Math.min(discount, amt); // never discount below a ₹0 total
  if (discount <= 0) return { ok: false, message: "This promo code doesn't reduce your order." };

  return {
    ok: true,
    promo: { id: p.id, code: p.code, kind: p.kind, value: Number(p.value) },
    discount,
  };
}

// Record a redemption once the booking insert has succeeded.
export async function recordPromoUsage(promoId, bookingId, userId, discount) {
  await query(
    `INSERT INTO promo_usages (promo_id, booking_id, user_id, discount_amount) VALUES ($1,$2,$3,$4)`,
    [promoId, bookingId, userId, discount]
  );
  await query(`UPDATE promo_codes SET used_count = used_count + 1 WHERE id = $1`, [promoId]);
}

/* ---------- customer: validate a code against the current order total ---------- */

api.post("/promos/validate", authRequired, promoLimiter, async (req, res) => {
  const { code, amount } = req.body || {};
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return res.status(400).json({ error: "A valid order amount is required." });
  }
  const r = await applyPromo(code, req.user.id, amt);
  if (!r.ok) return res.status(400).json({ error: r.message });
  res.json({
    valid: true,
    code: r.promo.code,
    kind: r.promo.kind,
    value: r.promo.value,
    discount: r.discount,
  });
});

/* ---------- admin CRUD ---------- */

const cleanDate = (v) => (v ? String(v).slice(0, 10) || null : null);
const numOrNull = (v) =>
  v === undefined || v === null || String(v).trim() === "" ? null : Number(v);

api.get("/admin/promos", authRequired, requireRole("admin"), async (_req, res) => {
  const { rows } = await query(`SELECT * FROM promo_codes ORDER BY created_at DESC, id DESC`);
  res.json(rows);
});

api.post("/admin/promos", authRequired, requireRole("admin"), async (req, res) => {
  const b = req.body || {};
  const code = String(b.code || "").trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(code)) {
    return res.status(400).json({ error: "Code must be 2–32 characters: uppercase letters, numbers, - or _." });
  }
  const kind = b.kind === "flat" ? "flat" : "percent";
  const value = Number(b.value);
  if (!Number.isFinite(value) || value <= 0) {
    return res.status(400).json({ error: "Discount value must be greater than 0." });
  }
  const min = Math.max(0, Number(b.minBookingValue) || 0);
  const perUser = Number.isInteger(Number(b.perUserLimit)) && Number(b.perUserLimit) > 0 ? Number(b.perUserLimit) : 1;
  const clash = await query(`SELECT id FROM promo_codes WHERE code = $1`, [code]);
  if (clash.rowCount > 0) return res.status(400).json({ error: `Code "${code}" already exists.` });
  const maxDiscount = numOrNull(b.maxDiscount);
  const usageLimit = numOrNull(b.usageLimit);
  const row = await query(
    `INSERT INTO promo_codes (code, kind, value, min_booking_value, max_discount, valid_from, valid_until, usage_limit, per_user_limit)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [
      code,
      kind,
      Math.round(value * 100) / 100,
      min,
      maxDiscount === null ? null : Math.max(0, maxDiscount),
      cleanDate(b.validFrom),
      cleanDate(b.validUntil),
      usageLimit === null ? null : Math.max(1, Math.round(usageLimit)),
      perUser,
    ]
  );
  res.status(201).json({ promo: row.rows[0] });
});

api.put("/admin/promos/:id", authRequired, requireRole("admin"), async (req, res) => {
  const cur = await query(`SELECT * FROM promo_codes WHERE id = $1`, [req.params.id]);
  if (cur.rowCount === 0) return res.status(404).json({ error: "Promo code not found" });
  const p = cur.rows[0];
  const b = req.body || {};
  const code = b.code === undefined ? p.code : String(b.code).trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,32}$/.test(code)) {
    return res.status(400).json({ error: "Code must be 2–32 characters: uppercase letters, numbers, - or _." });
  }
  if (b.code !== undefined) {
    const clash = await query(`SELECT id FROM promo_codes WHERE code = $1 AND id <> $2`, [code, req.params.id]);
    if (clash.rowCount > 0) return res.status(400).json({ error: `Code "${code}" already exists.` });
  }
  const kind = b.kind === undefined ? p.kind : b.kind === "flat" ? "flat" : "percent";
  const value = b.value === undefined ? Number(p.value) : Number(b.value);
  if (!Number.isFinite(value) || value <= 0) {
    return res.status(400).json({ error: "Discount value must be greater than 0." });
  }
  const maxDiscount = numOrNull(b.maxDiscount === undefined ? p.max_discount : b.maxDiscount);
  const usageLimit = numOrNull(b.usageLimit === undefined ? p.usage_limit : b.usageLimit);
  const row = await query(
    `UPDATE promo_codes SET
       code = $1, kind = $2, value = $3,
       min_booking_value = $4, max_discount = $5,
       valid_from = $6, valid_until = $7,
       usage_limit = $8, per_user_limit = $9
     WHERE id = $10 RETURNING *`,
    [
      code,
      kind,
      Math.round(value * 100) / 100,
      b.minBookingValue === undefined ? Number(p.min_booking_value) : Math.max(0, Number(b.minBookingValue) || 0),
      maxDiscount === null ? null : Math.max(0, maxDiscount),
      cleanDate(b.validFrom === undefined ? p.valid_from : b.validFrom),
      cleanDate(b.validUntil === undefined ? p.valid_until : b.validUntil),
      usageLimit === null ? null : Math.max(1, Math.round(usageLimit)),
      b.perUserLimit === undefined
        ? Number(p.per_user_limit)
        : Number.isInteger(Number(b.perUserLimit)) && Number(b.perUserLimit) > 0
          ? Number(b.perUserLimit)
          : 1,
      req.params.id,
    ]
  );
  res.json({ promo: row.rows[0] });
});

api.post("/admin/promos/:id/active", authRequired, requireRole("admin"), async (req, res) => {
  const active = req.body?.active === true;
  const row = await query(`UPDATE promo_codes SET active = $1 WHERE id = $2 RETURNING id, active`, [
    active,
    req.params.id,
  ]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Promo code not found" });
  res.json({ promo: row.rows[0] });
});

api.delete("/admin/promos/:id", authRequired, requireRole("admin"), async (req, res) => {
  const del = await query(`DELETE FROM promo_codes WHERE id = $1`, [req.params.id]);
  if (del.rowCount === 0) return res.status(404).json({ error: "Promo code not found" });
  res.json({ ok: true });
});

export default api;
