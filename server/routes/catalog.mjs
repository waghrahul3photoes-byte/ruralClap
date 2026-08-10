// Public discovery routes: health, localities, categories, services, availability & search.
import { query } from "../db.mjs";
import { createRouter } from "./wrap.mjs";
import { coverageContainsPoint } from "../lib/geo.mjs";

const api = createRouter();

// Service areas are admin-managed in the DB (see /admin/localities). Only live
// rows are served publicly, so the booking dropdown & footer stay in sync.
async function activeLocalities() {
  const { rows } = await query(
    "SELECT name FROM localities WHERE active = TRUE ORDER BY sort_order, name"
  );
  return rows.map((r) => r.name);
}

/* ---------- meta & discovery ---------- */

api.get("/health", async (_req, res) => {
  try {
    await query("SELECT 1");
    res.json({ ok: true, db: true, city: "Nashik", time: new Date().toISOString() });
  } catch (e) {
    res.status(503).json({ ok: false, db: false, error: e.message });
  }
});

api.get("/meta", async (_req, res) => {
  res.json({ city: "Nashik", localities: await activeLocalities() });
});

api.get("/categories", async (_req, res) => {
  const { rows } = await query(`
    SELECT c.*,
      (SELECT count(*) FROM services s WHERE s.category_id = c.id AND s.active = TRUE)::int AS service_count,
      (SELECT min(price) FROM services s WHERE s.category_id = c.id AND s.active = TRUE)::int AS starting_price
    FROM categories c
    WHERE c.active = TRUE
    ORDER BY c.sort_order, c.id
  `);
  res.json(rows);
});

api.get("/services", async (req, res) => {
  const { category, popular, q } = req.query;
  const params = [];
  let where = "s.active = TRUE AND c.active = TRUE";
  if (category) { params.push(category); where += ` AND c.slug = $${params.length}`; }
  if (popular === "1") where += " AND s.popular = true";
  if (q) {
    params.push(`%${q}%`);
    where += ` AND (s.name ILIKE $${params.length} OR s.name_marathi ILIKE $${params.length} OR s.keywords ILIKE $${params.length} OR c.name ILIKE $${params.length} OR c.keywords ILIKE $${params.length})`;
  }
  const { rows } = await query(`
    SELECT s.*, c.name AS category_name, c.slug AS category_slug, c.icon AS category_icon, c.color AS category_color,
      (SELECT count(*) FROM providers p WHERE s.id = ANY(p.service_ids))::int AS provider_count,
      COALESCE((
        SELECT json_agg(t)
        FROM (
          SELECT pv.id AS provider_id, ph.id AS photo_id
          FROM providers pv
          JOIN LATERAL (
            SELECT id FROM provider_photos ph2
            WHERE ph2.provider_id = pv.id
            ORDER BY ph2.created_at DESC, ph2.id DESC LIMIT 1
          ) ph ON true
          WHERE s.id = ANY(pv.service_ids) AND pv.verified = true AND pv.status <> 'suspended'
          ORDER BY pv.rating DESC, pv.reviews_count DESC
          LIMIT 3
        ) t
      ), '[]') AS top_provider_photos
    FROM services s
    JOIN categories c ON c.id = s.category_id
    WHERE ${where}
    ORDER BY s.popular DESC, s.sort_order, s.id
  `, params);
  res.json(rows);
});

api.get("/services/:slug", async (req, res) => {
  const svc = await query(`
    SELECT s.*, c.name AS category_name, c.slug AS category_slug, c.icon AS category_icon, c.color AS category_color
    FROM services s JOIN categories c ON c.id = s.category_id
    WHERE s.slug = $1 AND s.active = TRUE AND c.active = TRUE
  `, [req.params.slug]);
  if (svc.rowCount === 0) return res.status(404).json({ error: "Service not found" });

  const pros = await query(`
    SELECT * FROM providers
    WHERE $1::int = ANY(service_ids) AND verified = true AND status <> 'suspended'
    ORDER BY rating DESC, reviews_count DESC
    LIMIT 12
  `, [svc.rows[0].id]);

  // Expose whether each pro has drawn coverage (and where) without shipping the
  // raw polygons to the client — the booking UI uses this for its warn-only hints.
  res.json({
    service: svc.rows[0],
    providers: pros.rows.map((p) => {
      const { coverage_geo, ...rest } = p;
      return { ...rest, has_coverage: Array.isArray(coverage_geo) && coverage_geo.length > 0 };
    }),
  });
});

// Which time slots are already taken for a professional on a given date.
// Provider-specific only; "any available professional" matching is enforced
// server-side at booking time (prefers a pro who is still free at the slot).
api.get("/availability", async (req, res) => {
  const providerId = Number(req.query.providerId) || null;
  const date = String(req.query.date || "");
  const locality = String(req.query.locality || "").trim() || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: "A valid date (YYYY-MM-DD) is required." });
  }
  if (!providerId) return res.json({ date, providerId: null, booked: [], locality, coversLocality: null });

  const rows = await query(
    `SELECT DISTINCT slot_time FROM bookings
     WHERE provider_id = $1 AND slot_date = $2
       AND status IN ('confirmed','in_progress')`,
    [providerId, date]
  );

  // Warn-only coverage hint for the booking UI. null = can't determine (no
  // point available, or the pro's coverage is empty = serves anywhere).
  let coversLocality = null;
  const pinLat = Number(req.query.lat);
  const pinLng = Number(req.query.lng);
  let pt = Number.isFinite(pinLat) && Number.isFinite(pinLng) ? { lat: pinLat, lng: pinLng } : null;
  if (!pt && locality) {
    const loc = await query(
      "SELECT lat, lng FROM localities WHERE name ILIKE $1 AND lat IS NOT NULL AND lng IS NOT NULL",
      [locality]
    );
    if (loc.rowCount > 0) pt = { lat: Number(loc.rows[0].lat), lng: Number(loc.rows[0].lng) };
  }
  if (pt) {
    const pro = await query(`SELECT coverage_geo FROM providers WHERE id = $1`, [providerId]);
    const cov = pro.rows[0]?.coverage_geo ?? [];
    coversLocality = cov.length === 0 || coverageContainsPoint(cov, pt.lat, pt.lng);
  }
  res.json({ date, providerId, booked: rows.rows.map((r) => r.slot_time), locality, coversLocality });
});

api.get("/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.json({ services: [], providers: [] });
  const services = await query(`
    SELECT s.*, c.name AS category_name, c.slug AS category_slug, c.icon AS category_icon
    FROM services s JOIN categories c ON c.id = s.category_id
    WHERE s.active = TRUE AND c.active = TRUE
      AND (s.name ILIKE $1 OR s.name_marathi ILIKE $1 OR s.keywords ILIKE $1 OR c.name ILIKE $1 OR c.keywords ILIKE $1)
    ORDER BY s.popular DESC LIMIT 8
  `, [`%${q}%`]);
  const providers = await query(`
    SELECT * FROM providers WHERE name ILIKE $1 AND status <> 'suspended' ORDER BY rating DESC LIMIT 5
  `, [`%${q}%`]);
  res.json({ services: services.rows, providers: providers.rows });
});

// A pro's drawn coverage polygons — the booking pin map renders these so
// customers can see exactly where a professional works before they drop a pin.
api.get("/coverage", async (req, res) => {
  const providerId = Number(req.query.providerId) || null;
  if (!providerId) return res.json({ coverage: [] });
  const pro = await query(`SELECT coverage_geo FROM providers WHERE id = $1`, [providerId]);
  res.json({ coverage: pro.rows[0]?.coverage_geo ?? [] });
});

// Bulk coverage check for a set of professionals — the ServiceDetail page calls
// this once with the customer's point (pin or locality) and badges each card.
api.get("/coverage/check", async (req, res) => {
  const ids = String(req.query.providerIds || "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return res.status(400).json({ error: "providerIds (comma-separated) is required." });
  if (ids.length > 50) return res.status(400).json({ error: "Too many professionals — check up to 50 at once." });

  const locality = String(req.query.locality || "").trim() || null;
  const pinLat = Number(req.query.lat);
  const pinLng = Number(req.query.lng);
  let pt = Number.isFinite(pinLat) && Number.isFinite(pinLng) ? { lat: pinLat, lng: pinLng } : null;
  if (!pt && locality) {
    const loc = await query(
      "SELECT lat, lng FROM localities WHERE name ILIKE $1 AND lat IS NOT NULL AND lng IS NOT NULL",
      [locality]
    );
    if (loc.rowCount > 0) pt = { lat: Number(loc.rows[0].lat), lng: Number(loc.rows[0].lng) };
  }
  if (!pt) return res.status(400).json({ error: "A pin (lat, lng) or a known locality is required." });

  const { rows } = await query(`SELECT id, coverage_geo FROM providers WHERE id = ANY($1::int[])`, [ids]);
  const results = {};
  for (const row of rows) {
    const cov = row.coverage_geo ?? [];
    // No drawn coverage = serves anywhere.
    results[row.id] = cov.length === 0 || coverageContainsPoint(cov, pt.lat, pt.lng);
  }
  res.json({ results });
});

api.get("/localities", async (_req, res) => res.json(await activeLocalities()));

export default api;
