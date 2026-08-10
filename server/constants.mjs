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
