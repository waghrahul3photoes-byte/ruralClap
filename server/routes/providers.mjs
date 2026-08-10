// Public professional surface: partner applications and the public /providers/:id
// profile. The signed-in professional dashboard lives in ./pro/me.mjs and the
// work gallery in ./pro/photos.mjs — this file only serves non-/me traffic.
import { query } from "../db.mjs";
import { createRouter } from "./wrap.mjs";
import { applyLimiter } from "../lib/ratelimit.mjs";
import { optionalAuth } from "../lib/pro.mjs";

const api = createRouter();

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

export default api;
