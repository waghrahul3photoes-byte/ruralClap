// Shared server-side constants. Booking statuses and the "what the pro keeps"
// formula appear in many aggregate queries — defined once here so they can't
// drift between routes.
export const BOOKING_STATUS = Object.freeze({
  confirmed: "confirmed",
  inProgress: "in_progress",
  completed: "completed",
  cancelled: "cancelled",
});

// SQL fragment for what the pro keeps: gross minus the platform fee.
// Inlined into aggregate queries via template-literal interpolation.
export const KEEP_SQL = "total_price - COALESCE(platform_fee, 0)";

// Arrival-verification OTPs: short TTL, a tight attempt budget (6 digits are
// trivial to brute-force without it) and rarely-used resends.
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_RESENDS = 3;

// Slot-reminder schedule: a booking becomes eligible when its slot falls within
// windowMs of now, and the periodic sweep claims it anywhere inside the
// tolerance band (so the 5-minute tick never misses an edge). Each offset is
// remembered per booking in reminders_sent, so reminders fire independently
// and at most once each. Add a new offset here (with a fresh key) and the
// sweep, dedupe and tests generalize automatically.
export const REMINDER_OFFSETS = Object.freeze([
  Object.freeze({ key: "24h", windowMs: 24 * 3600 * 1000, toleranceMs: 2 * 3600 * 1000 }),
  Object.freeze({ key: "2h", windowMs: 2 * 3600 * 1000, toleranceMs: 10 * 60 * 1000 }),
]);
export const REMINDER_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
