// Admin console — catalog management: services, master services (categories)
// and localities (service areas). All routes are admin-only.
import { pool, query } from "../../db.mjs";
import { createRouter } from "../wrap.mjs";

// Mounted at /admin in api.mjs, behind a single authRequired + requireRole
// guard — these handlers never repeat the admin check.
const api = createRouter();

function slugify(s) {
  return (
    String(s)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "service"
  );
}

/* ---------- services ---------- */

// Service catalogue with commission rates (admin settings UI).
api.get("/services", async (_req, res) => {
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
api.post("/services", async (req, res) => {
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
api.put("/services/:id", async (req, res) => {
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
api.post("/services/:id/active", async (req, res) => {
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
api.post("/services/:id/commission", async (req, res) => {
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
api.get("/categories", async (_req, res) => {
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
api.post("/categories", async (req, res) => {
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
api.put("/categories/:id", async (req, res) => {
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
api.post("/categories/:id/active", async (req, res) => {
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
api.get("/localities", async (_req, res) => {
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
api.post("/localities", async (req, res) => {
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
api.put("/localities/:id", async (req, res) => {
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
api.post("/localities/:id/active", async (req, res) => {
  const active = req.body?.active === true;
  const cur = await query(`SELECT id FROM localities WHERE id = $1`, [req.params.id]);
  if (cur.rowCount === 0) return res.status(404).json({ error: "Locality not found" });
  const row = await query(
    `UPDATE localities SET active = $1 WHERE id = $2 RETURNING id, active`,
    [active, req.params.id]
  );
  res.json({ locality: row.rows[0] });
});

export default api;
