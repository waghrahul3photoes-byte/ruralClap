// Admin console — platform stats & earnings analytics: the dashboard numbers,
// gross/fee/payout analytics, the all-pros CSV export and its filtered totals.
import { query } from "../../db.mjs";
import { createRouter } from "../wrap.mjs";
import { toCsv } from "../../csv.mjs";
import { KEEP_SQL } from "../../constants.mjs";

// Mounted at /admin in api.mjs, behind a single authRequired + requireRole
// guard — these handlers never repeat the admin check.
const api = createRouter();

/* ---------- admin dashboard ---------- */

api.get("/stats", async (_req, res) => {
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

// Full platform earnings history as CSV — every completed job across all pros,
// ready for accounting/spreadsheets. Numbers are raw INR so they can be summed.
// Optional filters: ?from=YYYY-MM-DD&to=YYYY-MM-DD (by booking date) &providerId=ID.
function earningsFilter(query) {
  const { from, to, providerId } = query;
  const params = [];
  let where = "b.status = 'completed'";
  if (from) {
    params.push(from);
    where += ` AND b.created_at::date >= $${params.length}`;
  }
  if (to) {
    params.push(to);
    where += ` AND b.created_at::date <= $${params.length}`;
  }
  if (providerId && Number.isInteger(Number(providerId))) {
    params.push(Number(providerId));
    where += ` AND b.provider_id = $${params.length}`;
  }
  return { where, params };
}

api.get("/earnings/export.csv", async (req, res) => {
  const { where, params } = earningsFilter(req.query);
  const { rows } = await query(
    `SELECT b.booking_code, p.name AS professional, s.name AS service_name,
            b.slot_date, b.slot_time,
            u.name AS customer_name, u.phone AS customer_phone,
            b.address, b.locality,
            b.total_price::int AS total_price, COALESCE(b.discount_amount, 0)::int AS discount_amount,
            COALESCE(b.platform_fee, 0)::int AS platform_fee,
            b.payment_method, b.payment_status, b.promo_code, b.created_at
     FROM bookings b
     JOIN providers p ON p.id = b.provider_id
     JOIN services s ON s.id = b.service_id
     LEFT JOIN users u ON u.id = b.user_id
     WHERE ${where}
     ORDER BY b.created_at DESC, b.id DESC`,
    params
  );
  const csv = toCsv(rows, [
    { label: "Booking Code", key: "booking_code" },
    { label: "Professional", key: "professional" },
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
    { label: "Pro Kept (INR)", value: (r) => Number(r.total_price) - Number(r.platform_fee) },
    { label: "Payment", key: "payment_method" },
    { label: "Payment Status", key: "payment_status" },
    { label: "Booked At", key: "created_at" },
  ]);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ruralclap-all-pros-earnings.csv"');
  res.send(csv);
});

// Filtered totals for the export — gross, platform fees and pro payouts for
// exactly the same completed-booking scope (and filters) as the CSV export.
api.get("/earnings/totals", async (req, res) => {
  const { where, params } = earningsFilter(req.query);
  const { rows } = await query(
    `SELECT
       COALESCE(sum(b.total_price), 0)::int AS gross,
       COALESCE(sum(COALESCE(b.platform_fee, 0)), 0)::int AS fees,
       count(*)::int AS count
     FROM bookings b
     WHERE ${where}`,
    params
  );
  const { gross, fees, count } = rows[0];
  res.json({ gross, fees, payouts: gross - fees, count });
});

// Platform earnings & commission analytics.
api.get("/earnings", async (_req, res) => {
  const [ov, cat, mon, pros] = await Promise.all([
    query(`SELECT
      COALESCE(sum(total_price) FILTER (WHERE status = 'completed'), 0)::int AS gross_revenue,
      COALESCE(sum(COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS platform_earnings,
      COALESCE(sum(${KEEP_SQL}) FILTER (WHERE status = 'completed'), 0)::int AS pro_payouts,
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
      COALESCE(sum(${KEEP_SQL}) FILTER (WHERE b.status = 'completed'), 0)::int AS payout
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

export default api;
