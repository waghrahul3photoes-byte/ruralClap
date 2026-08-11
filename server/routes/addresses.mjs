// Customer-saved addresses — one-tap autofill presets for the booking wizard.
// Presets are an input convenience: bookings snapshot their own locality,
// address and pin, so nothing here changes booking semantics. Ownership is
// enforced on every query (the same WHERE id = $1 AND user_id = $2 pattern the
// booking cancel/review routes use), and the 10-address cap + single-default
// invariant are enforced server-side so no client can bypass them.
import { query } from "../db.mjs";
import { authRequired } from "../auth.mjs";
import { createRouter } from "./wrap.mjs";

const api = createRouter();
const MAX_ADDRESSES = 10;

const cleanLabel = (v) => {
  const s = String(v ?? "").trim();
  return s.length > 40 ? null : s;
};
const toCoord = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

api.get("/addresses", authRequired, async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM saved_addresses WHERE user_id = $1
     ORDER BY is_default DESC, created_at DESC`,
    [req.user.id]
  );
  res.json(rows);
});

api.post("/addresses", authRequired, async (req, res) => {
  const { label, locality, address, landmark, lat, lng, isDefault } = req.body || {};
  const lbl = cleanLabel(label);
  const addr = String(address ?? "").trim();
  if (!lbl) return res.status(400).json({ error: "Give this address a label up to 40 characters (e.g. Home, Work)." });
  if (addr.length < 8) {
    return res.status(400).json({ error: "Enter a full address with street (at least 8 characters)." });
  }
  const count = await query(`SELECT count(*)::int AS n FROM saved_addresses WHERE user_id = $1`, [req.user.id]);
  if (count.rows[0].n >= MAX_ADDRESSES) {
    return res.status(400).json({ error: `You can save up to ${MAX_ADDRESSES} addresses — delete one to add another.` });
  }
  // The first saved address becomes the default automatically; later ones only
  // when the customer asks (single-default invariant enforced below).
  const makeDefault = isDefault === true || count.rows[0].n === 0;
  const row = await query(
    `INSERT INTO saved_addresses (user_id, label, locality, address, landmark, lat, lng, is_default)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [req.user.id, lbl, locality || null, addr, landmark || null, toCoord(lat), toCoord(lng), makeDefault]
  );
  if (makeDefault) {
    await query(`UPDATE saved_addresses SET is_default = FALSE WHERE user_id = $1 AND id <> $2`, [req.user.id, row.rows[0].id]);
  }
  res.status(201).json({ address: row.rows[0] });
});

api.put("/addresses/:id", authRequired, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Invalid address." });
  const { label, locality, address, landmark, lat, lng, isDefault } = req.body || {};
  const lbl = label === undefined ? undefined : cleanLabel(label);
  const addr = address === undefined ? undefined : String(address).trim();
  if (lbl !== undefined && !lbl) return res.status(400).json({ error: "Give this address a label up to 40 characters." });
  if (addr !== undefined && addr.length < 8) {
    return res.status(400).json({ error: "Enter a full address with street (at least 8 characters)." });
  }
  if (isDefault === true) {
    await query(`UPDATE saved_addresses SET is_default = FALSE WHERE user_id = $1 AND id <> $2`, [req.user.id, id]);
  }
  const row = await query(
    `UPDATE saved_addresses SET
       label = COALESCE($1, label),
       locality = COALESCE($2, locality),
       address = COALESCE($3, address),
       landmark = COALESCE($4, landmark),
       lat = COALESCE($5, lat),
       lng = COALESCE($6, lng),
       is_default = COALESCE($7, is_default)
     WHERE id = $8 AND user_id = $9 RETURNING *`,
    [lbl ?? null, locality ?? null, addr ?? null, landmark ?? null, toCoord(lat), toCoord(lng),
     isDefault === true ? true : isDefault === false ? false : null, id, req.user.id]
  );
  if (row.rowCount === 0) return res.status(404).json({ error: "Address not found" });
  res.json({ address: row.rows[0] });
});

api.delete("/addresses/:id", authRequired, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Invalid address." });
  const row = await query(`DELETE FROM saved_addresses WHERE id = $1 AND user_id = $2 RETURNING id`, [id, req.user.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "Address not found" });
  // Deleting the default promotes the newest remaining address.
  await query(
    `UPDATE saved_addresses SET is_default = TRUE
     WHERE user_id = $1
       AND id = (
         SELECT id FROM saved_addresses
         WHERE user_id = $1
         ORDER BY created_at DESC, id DESC LIMIT 1
       )
       AND NOT EXISTS (SELECT 1 FROM saved_addresses WHERE user_id = $1 AND is_default = TRUE)`,
    [req.user.id]
  );
  res.json({ ok: true });
});

export default api;
