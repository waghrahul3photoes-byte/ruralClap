// ruralClap MCP tool registry — the AI-accessible surface of the platform.
//
// Every tool is a *declarative spec*: a name, a description the model reads,
// a Zod input shape (validates the call and advertises it to the client), a
// role allow-list, and a `call(args)` that maps 1:1 onto one existing REST
// endpoint. There is zero business logic here — server/mcp/index.mjs executes
// `call` through the real Express routes, so an MCP tool can never drift from
// the API. Adding a tool = adding one entry; the sweep/OTP/reminder engines
// stay exactly where they are.
//  // NOTE on shapes: the SDK's tool() registers *raw shapes* (plain objects of
  // zod schemas, e.g. { q: z.string() }) rather than z.object() instances —
  // cross-field rules are left to the REST routes, which are the source of
  // truth and already return precise 400s.
  // NOTE on roles: the DB role for professionals is 'professional' (seed + the
  // BecomePro flow), so pro tools allow-list that value, not 'pro'.
import { z } from "zod";

const intId = z.number().int().positive().describe("Numeric ID");

/** Serialize query params, dropping empty values (never emits a bare '?'). */
const qs = (params) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
};

/* ---------- shared input shapes ---------- */

const bookInput = {
  serviceId: intId.describe("Catalog service ID"),
  providerId: intId
    .optional()
    .describe("Preferred professional ID — omit to auto-match the best available professional"),
  slotDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Slot date as YYYY-MM-DD"),
  slotTime: z.string().regex(/^\d{2}:\d{2}$/).describe("Slot time as HH:MM (24-hour)"),
  locality: z.string().optional().describe("Locality/area name, e.g. 'Ambad'"),
  address: z.string().min(8).describe("Full door/street address (at least 8 characters)"),
  landmark: z.string().optional().describe("Nearby landmark, optional"),
  notes: z.string().optional().describe("Notes for the professional, optional"),
  paymentMethod: z
    .enum(["cod", "online", "upi"])
    .optional()
    .describe("Payment method; defaults to cash on delivery"),
  promoCode: z.string().optional().describe("Promo code to apply, optional"),
  lat: z.number().optional().describe("Pinned latitude (pair with lng to pin the exact spot)"),
  lng: z.number().optional().describe("Pinned longitude (pair with lat to pin the exact spot)"),
};

const profileInput = {
  bio: z.string().max(500).optional().describe("Short intro shown on the public profile"),
  locality: z.string().max(80).optional().describe("Base locality"),
  phone: z.string().max(15).optional().describe("Contact phone"),
  experienceYears: z
    .union([z.number().int().min(0).max(60), z.string().max(3)])
    .optional()
    .describe("Years of experience"),
  proNotes: z.string().max(500).optional().describe("Notes shown to customers"),
};

/* ---------- customer tools ---------- */

export const CUSTOMER_TOOLS = [
  {
    name: "customer_search_services",
    description:
      "Search the ruralClap service catalog. Returns active services with price, category and provider count. Optionally filter by category slug (e.g. 'ac-repair') or a free-text query.",
    roles: ["customer", "admin"],
    schema: {
      q: z.string().optional().describe("Free-text search over service/category names"),
      category: z.string().optional().describe("Category slug, e.g. 'ac-repair', 'plumbing'"),
    },
    call: (a) => ({
      method: "GET",
      path: `/services${qs({ q: a.q, category: a.category })}`,
    }),
  },
  {
    name: "customer_check_coverage",
    description:
      "Check whether a set of professionals serves a customer's location. Pass either a locality name or an exact pin (lat + lng) — one of the two is required (the API rejects calls with neither). Returns { providerId: true/false } per provider; 'true' means they cover the area.",
    roles: ["customer", "admin"],
    schema: {
      providerIds: z.array(intId).min(1).max(50).describe("Professionals to check (up to 50)"),
      locality: z.string().optional().describe("Locality name, e.g. 'Ambad'"),
      lat: z.number().optional().describe("Pinned latitude (alternative to locality)"),
      lng: z.number().optional().describe("Pinned longitude (alternative to locality)"),
    },
    call: (a) => ({
      method: "GET",
      path: `/coverage/check${qs({
        providerIds: a.providerIds.join(","),
        locality: a.locality,
        lat: a.lat,
        lng: a.lng,
      })}`,
    }),
  },
  {
    name: "customer_validate_promo",
    description:
      "Validate a promo code against an order amount before booking. Returns the discount if the code is valid, or an error explaining why it isn't.",
    roles: ["customer", "admin"],
    schema: {
      code: z.string().min(1).describe("Promo code to check"),
      amount: z.number().positive().describe("Order amount in rupees the code would apply to"),
    },
    call: (a) => ({
      method: "POST",
      path: "/promos/validate",
      body: { code: a.code, amount: a.amount },
    }),
  },
  {
    name: "customer_book_service",
    description:
      "Book a home service. Requires a serviceId plus a future slotDate/slotTime and a full address; optionally pin a providerId, locality, landmark, notes, paymentMethod or promoCode. The platform freezes price, promo and commission at booking time and returns the created booking.",
    roles: ["customer", "admin"],
    schema: bookInput,
    call: (a) => ({ method: "POST", path: "/bookings", body: a }),
  },
  {
    name: "customer_list_bookings",
    description: "List the signed-in customer's bookings, newest first, with service and professional details.",
    roles: ["customer", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/bookings" }),
  },
  {
    name: "customer_cancel_booking",
    description:
      "Cancel a confirmed booking. Free cancellation is only available up to 2 hours before the slot — later cancellations are rejected and need the support team.",
    roles: ["customer", "admin"],
    schema: { bookingId: intId.describe("The booking to cancel") },
    call: (a) => ({ method: "POST", path: `/bookings/${a.bookingId}/cancel` }),
  },
  {
    name: "customer_review_booking",
    description: "Rate a completed booking (1–5 stars) with an optional comment. Only possible after the job is completed, once per booking.",
    roles: ["customer", "admin"],
    schema: {
      bookingId: intId.describe("The completed booking"),
      rating: z.number().int().min(1).max(5).describe("Star rating 1–5"),
      comment: z.string().max(500).optional().describe("Optional review text"),
    },
    call: (a) => ({
      method: "POST",
      path: `/bookings/${a.bookingId}/review`,
      body: { rating: a.rating, comment: a.comment },
    }),
  },
  {
    name: "customer_confirm_arrival",
    description:
      "Confirm the professional has arrived by entering the 6-digit code sent to the customer's phone when the pro started the visit. Single-use, expires in 10 minutes, 5 wrong attempts lock it out.",
    roles: ["customer", "admin"],
    schema: {
      bookingId: intId.describe("The in-progress booking"),
      code: z.string().regex(/^\d{6}$/).describe("The 6-digit code from the SMS"),
    },
    call: (a) => ({
      method: "POST",
      path: `/bookings/${a.bookingId}/confirm-arrival`,
      body: { code: a.code },
    }),
  },
  {
    name: "customer_resend_arrival_otp",
    description: "Ask the platform to re-send the arrival verification code (capped at 3 resends per visit).",
    roles: ["customer", "admin"],
    schema: { bookingId: intId.describe("The in-progress booking") },
    call: (a) => ({ method: "POST", path: `/bookings/${a.bookingId}/arrival-otp` }),
  },
  {
    name: "customer_list_addresses",
    description: "List the customer's saved addresses (home/work presets) used for one-tap autofill when booking.",
    roles: ["customer", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/addresses" }),
  },
  {
    name: "customer_save_address",
    description:
      "Save an address preset (up to 10 per customer). The first saved address becomes the default automatically. Label it, e.g. 'Home' or 'Work'.",
    roles: ["customer", "admin"],
    schema: {
      label: z.string().min(1).max(40).describe("Short label, e.g. 'Home' or 'Work'"),
      address: z.string().min(8).describe("Full door/street address (at least 8 characters)"),
      locality: z.string().optional().describe("Locality/area name"),
      landmark: z.string().optional().describe("Nearby landmark"),
      lat: z.number().optional(),
      lng: z.number().optional(),
      isDefault: z.boolean().optional().describe("Set as the default address"),
    },
    call: (a) => ({ method: "POST", path: "/addresses", body: a }),
  },
  {
    name: "customer_delete_address",
    description: "Delete one of the customer's saved address presets.",
    roles: ["customer", "admin"],
    schema: { addressId: intId.describe("The saved address to delete") },
    call: (a) => ({ method: "DELETE", path: `/addresses/${a.addressId}` }),
  },
];

/* ---------- professional tools ---------- */

export const PRO_TOOLS = [
  {
    name: "pro_view_profile",
    description: "View the signed-in professional's own profile (name, locality, rating, verification, commission).",
    roles: ["professional", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/providers/me" }),
  },
  {
    name: "pro_view_stats",
    description: "Summary dashboard numbers for the signed-in professional: completed/in-progress/upcoming/cancelled job counts and total earnings.",
    roles: ["professional", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/providers/me/stats" }),
  },
  {
    name: "pro_view_jobs",
    description:
      "List the signed-in professional's jobs (newest/active first) with slot, customer name, phone, service and payment details. Safe to answer 'what jobs do I have today?'.",
    roles: ["professional", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/providers/me/bookings" }),
  },
  {
    name: "pro_update_job_status",
    description:
      "Start or complete a job. status 'in_progress' starts the visit — the customer is SMSed a one-time arrival code to confirm the pro reached the door. status 'completed' finishes the job and adds it to earnings. A job cannot be restarted once completed.",
    roles: ["professional", "admin"],
    schema: {
      bookingId: intId.describe("The job ID"),
      status: z.enum(["in_progress", "completed"]).describe("New job status"),
    },
    call: (a) => ({
      method: "POST",
      path: `/providers/me/bookings/${a.bookingId}/status`,
      body: { status: a.status },
    }),
  },
  {
    name: "pro_view_reviews",
    description: "List the reviews customers have left for the signed-in professional.",
    roles: ["professional", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/providers/me/reviews" }),
  },
  {
    name: "pro_update_profile",
    description: "Update the signed-in professional's public profile fields.",
    roles: ["professional", "admin"],
    schema: profileInput,
    call: (a) => ({ method: "PUT", path: "/providers/me/profile", body: a }),
  },
  {
    name: "pro_update_services",
    description: "Set which catalog services the professional offers. serviceIds must be active catalog services.",
    roles: ["professional", "admin"],
    schema: {
      serviceIds: z.array(intId).min(1).describe("Catalog service IDs the pro offers"),
    },
    call: (a) => ({ method: "PUT", path: "/providers/me/services", body: { serviceIds: a.serviceIds } }),
  },
  {
    name: "pro_view_coverage",
    description: "View the professional's drawn service-area polygons plus the live locality list.",
    roles: ["professional", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/providers/me/coverage" }),
  },
  {
    name: "pro_update_coverage",
    description:
      "Replace the professional's service-area polygons (GeoJSON 'Polygon' shapes, closed rings of [lng, lat] positions). Customers outside these areas cannot book this pro; empty coverage means the pro serves anywhere.",
    roles: ["professional", "admin"],
    schema: {
      coverage: z
        .array(
          z.object({
            type: z.literal("Polygon"),
            coordinates: z
              .array(z.array(z.array(z.number())))
              .describe("One closed ring of [lng, lat] positions (>= 4 points)"),
          })
        )
        .describe("Array of GeoJSON Polygon areas"),
    },
    call: (a) => ({ method: "PUT", path: "/providers/me/coverage", body: a }),
  },
  {
    name: "pro_view_payouts",
    description: "View the professional's payout history and pending withdrawal amount.",
    roles: ["professional", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/providers/me/payouts" }),
  },
  {
    name: "pro_request_payout",
    description:
      "Request a withdrawal from the professional's available earnings balance. Minimum ₹100; never exceeds the available balance. The request lands in a pending state for the ops team to process.",
    roles: ["professional", "admin"],
    schema: { amount: z.number().min(100).describe("Withdrawal amount in rupees (min ₹100)") },
    call: (a) => ({ method: "POST", path: "/providers/me/payouts", body: { amount: a.amount } }),
  },
  {
    name: "pro_view_notifications",
    description: "View the professional's in-app notifications (new jobs, booking alerts, payout updates).",
    roles: ["professional", "admin"],
    schema: {},
    call: () => ({ method: "GET", path: "/providers/me/notifications" }),
  },
];
