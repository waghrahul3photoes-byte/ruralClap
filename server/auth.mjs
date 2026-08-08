// ruralClap — JWT auth + password hashing (server side, plain JS module).
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { query } from "./db.mjs";

// The dev fallback secret lives in this public repo, so it must never be used in
// production: anyone who reads the code could forge admin tokens. Fail fast at
// boot instead of silently running with a guessable secret.
if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  throw new Error(
    "[ruralclap] JWT_SECRET is required in production. Generate one with `openssl rand -hex 32` and set it (Freebuff: Keys / API keys)."
  );
}

export const JWT_SECRET = process.env.JWT_SECRET || "ruralclap-dev-secret-change-me";

export function hashPassword(pw) {
  return bcrypt.hashSync(String(pw), 10);
}

export function verifyPassword(pw, hash) {
  return bcrypt.compareSync(String(pw), String(hash));
}

export function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role, phone: user.phone || null },
    JWT_SECRET,
    { expiresIn: "30d" }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export function requireRole(role) {
  // Trusts the database, not the (up to 30-day-old) JWT claim: demoting or
  // deleting a user takes effect immediately, and a leaked token can never
  // grant role access by itself.
  return async (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Authentication required. Please sign in." });
    try {
      const { rows } = await query(`SELECT role FROM users WHERE id = $1`, [req.user.id]);
      if (rows.length === 0 || rows[0].role !== role) {
        return res.status(403).json({ error: "You don't have permission to do that." });
      }
      req.user.role = rows[0].role; // keep the request context in sync
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function authRequired(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: "Authentication required. Please sign in." });
  }
  try {
    req.user = verifyToken(token);
    next();
  } catch {
    return res.status(401).json({ error: "Your session expired. Please sign in again." });
  }
}
