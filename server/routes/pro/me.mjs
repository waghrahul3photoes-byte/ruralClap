// The professional dashboard — everything under /providers/me: stats, the job
// queue, reviews, the notification feed, profile/coverage management and
// payout requests. (Work-gallery photos live in ./photos.mjs.)
import { query } from "../../db.mjs";
import { authRequired } from "../../auth.mjs";
import { createRouter } from "../wrap.mjs";
import { resolveProviderForUser } from "../../lib/pro.mjs";
import { deriveServiceAreas, validateCoverage } from "../../lib/geo.mjs";
import { coverageLimiter, payoutLimiter } from "../../lib/ratelimit.mjs";
import { completedEarnings, payoutSums } from "../../lib/earnings.mjs";
import { notifyCustomer } from "../../lib/notify.mjs";
import { issueForBooking, sanitizeBooking } from "../../lib/otp.mjs";
import { toCsv } from "../../csv.mjs";
import { KEEP_SQL } from "../../constants.mjs";

const api = createRouter();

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
  const [agg, monthly, money, history, withdrawals] = await Promise.all([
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
    completedEarnings(pro.id),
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
    payoutSums(pro.id),
  ]);
  const earned = money.earned;
  res.json({
    profile: pro,
    ...agg.rows[0],
    earnings: earned,
    this_month: money.this_month,
    platform_fees: money.platform_fees,
    withdrawn: withdrawals.withdrawn,
    pending_withdrawals: withdrawals.pending,
    available_balance: earned - withdrawals.withdrawn,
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
     JOIN users u ON u.id = b.user_id       WHERE b.provider_id = $1
     ORDER BY
       CASE b.status WHEN 'in_progress' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END,
       b.slot_date, b.slot_time`,
    [pro.id]
  );
  // OTP internals (hash, attempt counters) never leave the API.
  res.json(rows.map(sanitizeBooking));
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
  if (status === "in_progress") {
    // Starting the visit issues the arrival OTP and SMSes it to the customer
    // (the code rides in the message data — never in the in-app copy).
    const code = await issueForBooking(booking.id);
    notifyCustomer("arrival-otp", booking.id, { code }).catch(() => {});
  } else {
    notifyCustomer("job-completed", booking.id).catch(() => {});
  }
  res.json({ booking: sanitizeBooking(booking) });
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
    payoutSums(pro.id),
  ]);
  res.json({ payouts: rows.rows, pendingAmount: pending.pending });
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
  const [earned, withdrawn] = await Promise.all([completedEarnings(pro.id), payoutSums(pro.id)]);
  const available = earned.earned - withdrawn.withdrawn;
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
