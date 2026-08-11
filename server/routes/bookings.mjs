// Customer booking lifecycle: create, list, cancel and review.
import { query } from "../db.mjs";
import { authRequired } from "../auth.mjs";
import { createRouter } from "./wrap.mjs";
import { coverageContainsPoint } from "../lib/geo.mjs";
import { bookingLimiter } from "../lib/ratelimit.mjs";
import { applyPromo, recordPromoUsage } from "./promos.mjs";
import { notifyCustomer, notifyProNewJob } from "../lib/notify.mjs";
import { issueForBooking, sanitizeBooking, verifyForBooking } from "../lib/otp.mjs";
import { OTP_MAX_RESENDS } from "../constants.mjs";

const api = createRouter();

/* ---------- bookings ---------- */

api.post("/bookings", authRequired, bookingLimiter, async (req, res) => {
  const { serviceId, providerId, slotDate, slotTime, locality, address, landmark, notes, paymentMethod, promoCode } = req.body || {};
  if (!serviceId || !slotDate || !slotTime || !address) {
    return res.status(400).json({ error: "Service, date, time and address are required." });
  }
  const svc = await query(`SELECT * FROM services WHERE id = $1`, [serviceId]);
  if (svc.rowCount === 0) return res.status(404).json({ error: "Service not found" });

  // Resolve the booking point for the coverage gate. A customer-dropped pin
  // (exact lat/lng) wins over the locality's centre point. Invalid pin
  // coordinates are rejected outright — the "can't verify" fallback must only
  // apply when the customer didn't pin anything.
  let point = null;
  const { lat: rawLat, lng: rawLng } = req.body || {};
  const hasPin = rawLat !== undefined && rawLat !== null && rawLng !== undefined && rawLng !== null;
  if (hasPin) {
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: "Your pinned location looks invalid — please drop the pin again." });
    }
    point = { lat, lng };
  } else if (locality) {
    const loc = await query(
      "SELECT lat, lng FROM localities WHERE name ILIKE $1 AND lat IS NOT NULL AND lng IS NOT NULL",
      [locality]
    );
    if (loc.rowCount > 0) point = { lat: Number(loc.rows[0].lat), lng: Number(loc.rows[0].lng) };
  }

  // Slot integrity: a professional can only take one job per time slot.
  // Held (suspended) or unverified pros can never be assigned, even if picked directly.
  // The insert below is atomic — a partial unique index on
  // (provider_id, slot_date, slot_time) for live bookings is the race-proof
  // backstop, so two simultaneous bookings can never both win the same pro+slot.
  let assignedProviderId = Number(providerId) || null;
  const freeProQuery = `SELECT id, coverage_geo FROM providers p
       WHERE p.verified = true AND p.status <> 'suspended' AND $1::int = ANY(p.service_ids)
         AND NOT EXISTS (
           SELECT 1 FROM bookings b
           WHERE b.provider_id = p.id AND b.slot_date = $2 AND b.slot_time = $3
             AND b.status IN ('confirmed','in_progress')
         )
       ORDER BY (p.locality = $4) DESC, p.rating DESC, p.reviews_count DESC
       LIMIT 20`;

  // A pro qualifies when they're free at the slot AND their drawn coverage
  // contains the booking point (empty coverage = serves anywhere).
  const qualifies = (cov) =>
    !point || !Array.isArray(cov) || cov.length === 0 || coverageContainsPoint(cov, point.lat, point.lng);
  const pickFree = async () => {
    const free = await query(freeProQuery, [svc.rows[0].id, slotDate, slotTime, locality || null]);
    for (const row of free.rows) {
      if (qualifies(row.coverage_geo)) return row.id;
    }
    return null;
  };

  if (assignedProviderId) {
    const proRow = await query(
      `SELECT id, name, verified, status, coverage_geo FROM providers WHERE id = $1`,
      [assignedProviderId]
    );
    if (proRow.rowCount === 0) return res.status(404).json({ error: "Professional not found." });
    const pro = proRow.rows[0];
    if (!pro.verified || pro.status === "suspended") {
      return res.status(403).json({ error: "This professional is not currently available. Please pick another professional." });
    }
    // Hard block: a customer can't book a pro whose drawn coverage excludes
    // their locality. The booking UI warns first — this is the final gate.
    if (
      point &&
      Array.isArray(pro.coverage_geo) &&
      pro.coverage_geo.length > 0 &&
      !coverageContainsPoint(pro.coverage_geo, point.lat, point.lng)
    ) {
      return res.status(400).json({
        error: `${pro.name} doesn't serve ${locality} yet. Pick a professional who covers your area, or choose "Any available professional" and we'll match you with one.`,
      });
    }
  } else {
    // Auto-match: assign the best-rated verified pro who is still free at this
    // slot AND covers the booking locality.
    const picked = await pickFree();
    if (!picked) {
      return res.status(409).json({
        error: point
          ? `No professional covers ${locality} yet. Try another locality or a different time slot.`
          : `All our professionals are booked for ${slotTime} on this date. Please pick another time slot.`,
      });
    }
    assignedProviderId = picked;
  }

  const code = `RC-${Date.now().toString(36).toUpperCase().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
  const method = paymentMethod === "online" ? "card" : paymentMethod === "upi" ? "upi" : "cod";
  // Promo discount: validated against the original price before insert. The
  // discounted amount becomes total_price — the figure payments, pro earnings
  // and refunds all read — while the code + discount are snapshotted for
  // history. Usage is recorded only after the insert succeeds, so a raced
  // booking never burns a redemption.
  const originalPrice = Number(svc.rows[0].price);
  let promo = null;
  let totalPrice = originalPrice;
  if (promoCode) {
    const applied = await applyPromo(promoCode, req.user.id, originalPrice);
    if (!applied.ok) return res.status(400).json({ error: applied.message });
    promo = applied;
    totalPrice = Math.max(0, originalPrice - applied.discount);
  }
  // Freeze the platform commission at booking time for accurate admin earnings.
  // A per-pro override (providers.commission_percent) wins over the service default.
  let commissionPct = Number(svc.rows[0].commission_percent ?? 15);
  const pctRow = await query(`SELECT commission_percent FROM providers WHERE id = $1`, [assignedProviderId]);
  if (pctRow.rows[0]?.commission_percent != null) commissionPct = Number(pctRow.rows[0].commission_percent);
  const fee = Math.round((totalPrice * commissionPct) / 100);

  const insert = () =>
    query(
      `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, landmark, notes, status, total_price, platform_fee, payment_status, payment_method, lat, lng, promo_id, promo_code, discount_amount, original_price)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'confirmed',$11,$12,'pending',$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (provider_id, slot_date, slot_time)
         WHERE status IN ('confirmed','in_progress')
       DO NOTHING
       RETURNING *`,
      [code, req.user.id, serviceId, assignedProviderId, slotDate, slotTime, locality || null,
       address, landmark || null, notes || null, totalPrice, fee, method,
       point?.lat ?? null, point?.lng ?? null,
       promo?.promo.id ?? null, promo?.promo.code ?? null, promo?.discount ?? 0,
       promo ? originalPrice : null]
    );

  let row = await insert();
  if (row.rowCount === 0 && !Number(providerId)) {
    // Raced: the auto-picked pro was booked between our check and the insert.
    // Re-pick (the NOT EXISTS now excludes them) and retry a few times.
    for (let attempt = 0; attempt < 4 && row.rowCount === 0; attempt++) {
      const picked = await pickFree();
      if (!picked) break;
      assignedProviderId = picked;
      row = await insert();
    }
  }
  if (row.rowCount === 0) {
    const pretty = new Date(`${slotDate}T00:00:00`).toLocaleDateString("en-IN", {
      weekday: "short", day: "numeric", month: "short",
    });
    return res.status(409).json({
      error: Number(providerId)
        ? `This professional is already booked for ${slotTime} on ${pretty}. Please pick another time or professional.`
        : `All our professionals are booked for ${slotTime} on this date. Please pick another time slot.`,
    });
  }
  if (promo) {
    await recordPromoUsage(promo.promo.id, row.rows[0].id, req.user.id, promo.discount);
  }
  // Lifecycle alerts — fire-and-forget; a slow messaging provider must never
  // delay the booking confirmation (notify* never throws, all failures are
  // audited in the notifications table).
  notifyCustomer("booking-confirmed", row.rows[0].id, { payment: method }).catch(() => {});
  notifyProNewJob(row.rows[0].id).catch(() => {});
  res.status(201).json({ booking: row.rows[0] });
});

api.get("/bookings", authRequired, async (req, res) => {
  const { rows } = await query(`
    SELECT b.*,
      s.name AS service_name, s.slug AS service_slug, s.price AS service_price,
      c.name AS category_name, c.icon AS category_icon,
      p.name AS provider_name, p.rating AS provider_rating, p.locality AS provider_locality,
      EXISTS(SELECT 1 FROM reviews r WHERE r.booking_id = b.id) AS reviewed
    FROM bookings b
    JOIN services s ON s.id = b.service_id
    JOIN categories c ON c.id = s.category_id
    LEFT JOIN providers p ON p.id = b.provider_id
    WHERE b.user_id = $1
    ORDER BY b.created_at DESC
    -- Payload safety valve: the client pages this list, so cap what we ship.
    LIMIT 100
  `, [req.user.id]);
  // OTP internals (hash, attempt counters) never leave the API.
  res.json(rows.map(sanitizeBooking));
});

// Customer confirms the pro arrived by entering the 6-digit code from their
// SMS. Single-use, short TTL, tight attempt budget — all enforced in lib/otp.
api.post("/bookings/:id/confirm-arrival", authRequired, async (req, res) => {
  const { code } = req.body || {};
  if (!/^\d{6}$/.test(String(code ?? ""))) {
    return res.status(400).json({ error: "Enter the 6-digit code you received on SMS." });
  }
  const found = await query(`SELECT id FROM bookings WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
  if (found.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  const result = await verifyForBooking(Number(req.params.id), String(code));
  if (result.ok) return res.json({ ok: true });
  const messages = {
    "already-verified": "Arrival is already verified for this booking.",
    "not-issued": "No verification code has been issued yet — wait for your professional to start the visit.",
    "not-in-progress": "Arrival can only be confirmed while the visit is in progress.",
    expired: "That code has expired. Tap \"Resend code\" to get a fresh one.",
    locked: "Too many incorrect attempts. Tap \"Resend code\" to get a fresh one.",
    wrong: "That code doesn't match. Check your SMS and try again.",
  };
  return res.status(400).json({ error: messages[result.reason] ?? "Verification failed. Please try again." });
});

// Customer asks for a fresh code (didn't arrive / expired). Regenerates the
// code and invalidates the old one; capped per booking to stop SMS-cost abuse.
api.post("/bookings/:id/arrival-otp", authRequired, async (req, res) => {
  const found = await query(`SELECT * FROM bookings WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
  if (found.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  const booking = found.rows[0];
  if (booking.status !== "in_progress") {
    return res.status(400).json({ error: "The verification code is only available while the visit is in progress." });
  }
  if (booking.arrival_verified_at) {
    return res.status(400).json({ error: "Arrival is already verified." });
  }
  if (!booking.arrival_otp_hash) {
    return res.status(400).json({ error: "No verification code has been issued yet — wait for your professional to start the visit." });
  }
  if (Number(booking.arrival_otp_resends ?? 0) >= OTP_MAX_RESENDS) {
    return res.status(400).json({ error: "Too many resends — the code is sent to your phone once the visit starts." });
  }
  const code = await issueForBooking(booking.id); // regenerates + resets counters
  await query(`UPDATE bookings SET arrival_otp_resends = arrival_otp_resends + 1 WHERE id = $1`, [booking.id]);
  notifyCustomer("arrival-otp", booking.id, { code }).catch(() => {});
  res.json({ ok: true });
});

api.post("/bookings/:id/cancel", authRequired, async (req, res) => {
  const found = await query(`SELECT * FROM bookings WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
  if (found.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  const b = found.rows[0];
  if (b.status !== "confirmed") {
    return res.status(400).json({ error: "This booking cannot be cancelled (it may already be in progress or completed)." });
  }
  // Free cancellation window — the UI advertises "cancel up to 2 hours before the
  // slot", so the server enforces it: late cancels need the Nashik ops team.
  // Normalize both parts before parsing: pg returns DATE columns as Date
  // objects and TIME/TEXT columns can carry seconds ("HH:MM:SS"). A malformed
  // timestamp must never bypass the window guard.
  const slotDate = b.slot_date instanceof Date ? b.slot_date.toISOString().slice(0, 10) : String(b.slot_date).slice(0, 10);
  const slotTime = String(b.slot_time).slice(0, 5);
  const slotStart = new Date(`${slotDate}T${slotTime}:00`).getTime();
  if (Number.isFinite(slotStart) && Date.now() >= slotStart - 2 * 60 * 60 * 1000) {
    return res.status(400).json({
      error: "Free cancellation closed — bookings can be cancelled up to 2 hours before the slot. Please call the Nashik support team.",
    });
  }
  const row = await query(
    `UPDATE bookings SET status = 'cancelled' WHERE id = $1 AND status = 'confirmed' RETURNING *`,
    [req.params.id]
  );
  res.json({ booking: row.rows[0] });
});

api.post("/bookings/:id/review", authRequired, async (req, res) => {
  const { rating, comment } = req.body || {};
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) return res.status(400).json({ error: "Rating must be between 1 and 5." });
  const booking = await query(
    `SELECT * FROM bookings WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]
  );
  if (booking.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  if (booking.rows[0].status !== "completed") {
    return res.status(400).json({ error: "You can rate a booking only after it is completed." });
  }
  const pid = booking.rows[0].provider_id;
  if (!pid) return res.status(400).json({ error: "This booking has no assigned professional yet." });
  const existing = await query(`SELECT id FROM reviews WHERE booking_id = $1`, [booking.rows[0].id]);
  if (existing.rowCount > 0) return res.status(409).json({ error: "You have already reviewed this booking." });

  await query(
    `INSERT INTO reviews (booking_id, provider_id, user_id, rating, comment) VALUES ($1,$2,$3,$4,$5)`,
    [booking.rows[0].id, pid, req.user.id, r, comment || null]
  );
  await query(
    `UPDATE providers SET rating = (SELECT round(avg(rating),1) FROM reviews WHERE provider_id = $1),
       reviews_count = (SELECT count(*) FROM reviews WHERE provider_id = $1) WHERE id = $1`,
    [pid]
  );
  res.status(201).json({ ok: true });
});

export default api;
