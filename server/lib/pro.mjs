// Shared helpers for the professional routers: resolve the providers row linked
// to the signed-in user (used by every /providers/me endpoint) and the optional
// auth middleware for public routes that enrich when a token is present.
import { query } from "../db.mjs";
import { verifyToken } from "../auth.mjs";

/* Bearer token if present — never blocks the request. */
export function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (token) {
    try {
      req.user = verifyToken(token);
    } catch {
      /* stale token — treat as signed out */
    }
  }
  next();
}

/* Resolve the provider profile linked to the signed-in user. */
export async function resolveProviderForUser(req) {
  if (!req.user) return null;
  let row = await query(`SELECT * FROM providers WHERE user_id = $1`, [req.user.id]);
  if (row.rowCount === 0 && req.user.phone) {
    row = await query(`SELECT * FROM providers WHERE phone = $1`, [req.user.phone]);
  }
  if (row.rowCount === 0 && req.user.email) {
    row = await query(`SELECT * FROM providers WHERE lower(email) = lower($1)`, [req.user.email]);
  }
  return row.rows[0] || null;
}
