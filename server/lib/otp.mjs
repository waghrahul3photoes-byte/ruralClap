// Arrival-verification OTPs — generated when a pro starts a visit, verified by
// the customer (trust + safety: the customer confirms the pro is really at the
// door). Only the bcrypt hash is persisted, never the plaintext; codes are
// single-use with a short TTL. All state lives on the bookings row, so the
// attempt budget and resend cap survive restarts and are trivially testable.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { query } from "../db.mjs";
import { OTP_MAX_ATTEMPTS, OTP_MAX_RESENDS, OTP_TTL_MINUTES } from "../constants.mjs";

// bcrypt rounds: OTPs are 6 low-entropy digits with a 10-minute TTL — rounds 8
// keep verify fast at scale while still costing a brute-forcer real work.
const ROUNDS = 8;

/** Generate + store a fresh code for a booking; returns the plaintext code. */
export async function issueForBooking(bookingId) {
  const code = String(crypto.randomInt(100000, 1000000));
  const hash = bcrypt.hashSync(code, ROUNDS);
  await query(
    `UPDATE bookings SET
       arrival_otp_hash = $1,
       arrival_otp_expires_at = now() + ($2::int || ' minutes')::interval,
       arrival_otp_attempts = 0,
       arrival_otp_resends = 0
     WHERE id = $3`,
    [hash, OTP_TTL_MINUTES, bookingId]
  );
  return code;
}

/** Verify a submitted code against the booking's stored hash. Never throws. */
export async function verifyForBooking(bookingId, code) {
  const { rows } = await query(
    `SELECT status, arrival_otp_hash, arrival_otp_expires_at,
            arrival_otp_attempts, arrival_verified_at
     FROM bookings WHERE id = $1`,
    [bookingId]
  );
  if (rows.length === 0) return { ok: false, reason: "not-found" };
  const b = rows[0];
  if (b.arrival_verified_at) return { ok: false, reason: "already-verified" };
  if (b.status !== "in_progress") return { ok: false, reason: "not-in-progress" };
  if (!b.arrival_otp_hash) return { ok: false, reason: "not-issued" };
  const expires = b.arrival_otp_expires_at ? new Date(b.arrival_otp_expires_at).getTime() : 0;
  if (expires <= Date.now()) return { ok: false, reason: "expired" };
  const attempts = Number(b.arrival_otp_attempts ?? 0);
  if (attempts >= OTP_MAX_ATTEMPTS) return { ok: false, reason: "locked" };
  let good = false;
  try {
    good = bcrypt.compareSync(String(code ?? ""), b.arrival_otp_hash);
  } catch {
    good = false; // malformed stored hash — treat as a mismatch, never throw
  }
  if (!good) {
    const upd = await query(
      `UPDATE bookings SET arrival_otp_attempts = arrival_otp_attempts + 1
       WHERE id = $1 RETURNING arrival_otp_attempts`,
      [bookingId]
    );
    const n = Number(upd.rows[0]?.arrival_otp_attempts ?? attempts + 1);
    return { ok: false, reason: n >= OTP_MAX_ATTEMPTS ? "locked" : "wrong" };
  }
  await query(
    `UPDATE bookings SET arrival_verified_at = now(), arrival_otp_hash = NULL,
       arrival_otp_attempts = 0, arrival_otp_resends = 0
     WHERE id = $1`,
    [bookingId]
  );
  return { ok: true };
}

/** Strip OTP internals before a booking ever leaves the API (client, pro queue, admin). */
export function sanitizeBooking(booking) {
  if (!booking) return booking;
  // arrival_verified_at is intentionally kept — the client reads it to render
  // the "Arrival verified ✓" state. Everything else OTP-related stays server-side.
  const { arrival_otp_hash, arrival_otp_attempts, arrival_otp_resends, arrival_otp_expires_at, ...rest } = booking;
  return rest;
}
