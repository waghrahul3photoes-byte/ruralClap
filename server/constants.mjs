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
