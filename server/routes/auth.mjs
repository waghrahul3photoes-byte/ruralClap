// Account creation, sign-in and the signed-in user profile.
import rateLimit from "express-rate-limit";
import { query } from "../db.mjs";
import { authRequired, hashPassword, signToken, verifyPassword } from "../auth.mjs";
import { createRouter } from "./wrap.mjs";

const api = createRouter();

// Brute-force guard on the credential endpoints (per IP).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a few minutes and try again." },
});

function publicUser(row) {
  return {
    id: row.id, name: row.name, email: row.email, phone: row.phone,
    role: row.role, city: row.city, created_at: row.created_at,
  };
}

/* ---------- auth ---------- */

api.post("/auth/register", authLimiter, async (req, res) => {
  const { name, email, phone, password } = req.body || {};
  if (!name || !email || !password || password.length < 6) {
    return res.status(400).json({ error: "Name, valid email and a password of 6+ characters are required." });
  }
  const existing = await query(`SELECT id FROM users WHERE lower(email) = lower($1)`, [email]);
  if (existing.rowCount > 0) return res.status(409).json({ error: "An account with this email already exists. Try signing in." });
  const row = await query(
    `INSERT INTO users (name, email, phone, password_hash) VALUES ($1,$2,$3,$4) RETURNING *`,
    [name.trim(), email.trim().toLowerCase(), phone || null, hashPassword(password)]
  );
  const user = row.rows[0];
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

api.post("/auth/login", authLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Email and password are required." });
  const row = await query(`SELECT * FROM users WHERE lower(email) = lower($1)`, [email]);
  const user = row.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  res.json({ token: signToken(user), user: publicUser(user) });
});

api.get("/me", authRequired, async (req, res) => {
  const row = await query(`SELECT * FROM users WHERE id = $1`, [req.user.id]);
  if (row.rowCount === 0) return res.status(404).json({ error: "User not found" });
  res.json(publicUser(row.rows[0]));
});

export default api;
