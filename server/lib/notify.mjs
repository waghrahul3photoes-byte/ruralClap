// Booking lifecycle notifications.
//
// Channels: SMS + WhatsApp + email, orchestrated through Knock
// (https://knock.app) — a programmable notification platform with a free tier
// that handles Indian DLT-friendly delivery. Each lifecycle event maps to a
// Knock workflow whose key matches the event name, e.g. "booking-confirmed":
//   booking-confirmed  → customer, right after a booking is created
//   new-job-assigned   → professional, when a booking is assigned to them
//   slot-reminder      → customer, ~24h before the slot (no-show prevention)
//   arrival-otp        → customer, when the pro starts the visit (6-digit code
//                        to confirm arrival — the code rides in the message
//                        data for the SMS template and is deliberately never
//                        put in the in-app title/body)
//   job-completed      → customer, when the pro finishes the visit
//   payment-receipt    → customer, when the payment is marked paid
// The workflows (and their SMS/WhatsApp/email templates) are configured in the
// Knock dashboard; the data payload below is what templates interpolate.
//
// Fallback: when KNOCK_API_KEY is not configured (local dev / before the key
// is added), every event is still written to the notifications table with
// status 'skipped' and logged — so the audit trail and tests work with no
// credentials. Notification sends are fire-and-forget from the routes: a slow
// or down messaging provider can never slow down (or fail) a booking response.
//
// In-app feed: every audit row also carries a human-readable title/body and a
// deep link, which the notification centre (GET /notifications) surfaces.

import { query } from "../db.mjs";

const SEND_TIMEOUT_MS = 5000;

let knockClient = null;
let knockUnavailable = false;

async function getKnock() {
  if (knockClient || knockUnavailable) return knockClient;
  if (!process.env.KNOCK_API_KEY) return null;
  try {
    const { Knock } = await import("@knocklabs/node");
    knockClient = new Knock(process.env.KNOCK_API_KEY);
    return knockClient;
  } catch (e) {
    console.warn("[notify] @knocklabs/node unavailable — notifications will be logged only:", e.message);
    knockUnavailable = true;
    return null;
  }
}

/** Full booking context (service, pro, customer contact) for message data. */
export async function bookingDetails(bookingId) {
  const { rows } = await query(
    `SELECT b.*,
       s.name AS service_name,
       p.name AS provider_name,
       u.name AS customer_name, u.phone AS customer_phone, u.email AS customer_email
     FROM bookings b
     JOIN services s ON s.id = b.service_id
     LEFT JOIN providers p ON p.id = b.provider_id
     JOIN users u ON u.id = b.user_id
     WHERE b.id = $1`,
    [bookingId]
  );
  return rows[0] ?? null;
}

const slotDate = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").slice(0, 10));
const slotTime = (v) => String(v ?? "").slice(0, 5);

/**
 * Notify the customer linked to a booking about a lifecycle event.
 * Never throws — failures are recorded on the notification row.
 */
export async function notifyCustomer(event, bookingId, extra = {}) {
  const b = await bookingDetails(bookingId);
  if (!b) return null;
  const data = {
    name: b.customer_name,
    booking_code: b.booking_code,
    service: b.service_name,
    provider: b.provider_name ?? "a verified professional",
    slot_date: slotDate(b.slot_date),
    slot_time: slotTime(b.slot_time),
    address: b.address,
    locality: b.locality,
    amount: Number(b.total_price),
    discount: Number(b.discount_amount ?? 0),
    promo_code: b.promo_code,
    ...extra,
  };
  return notify(event, {
    recipient: {
      id: String(b.user_id),
      name: b.customer_name,
      email: b.customer_email ?? undefined,
      phone_number: b.customer_phone ?? undefined,
    },
    recipientLabel: b.customer_phone || b.customer_email || `user #${b.user_id}`,
    bookingId,
    providerId: b.provider_id,
    data,
  });
}

/** Notify the professional assigned to a booking that a new job arrived. */
export async function notifyProNewJob(bookingId) {
  const b = await bookingDetails(bookingId);
  if (!b || !b.provider_id) return null;
  const pro = await query(`SELECT id, name, user_id, locality FROM providers WHERE id = $1`, [b.provider_id]);
  if (pro.rowCount === 0 || !pro.rows[0].user_id) return null;
  const p = pro.rows[0];
  const u = await query(`SELECT id, name, phone, email FROM users WHERE id = $1`, [p.user_id]);
  if (u.rowCount === 0) return null;
  const user = u.rows[0];
  return notify("new-job-assigned", {
    recipient: {
      id: String(user.id),
      name: p.name,
      email: user.email ?? undefined,
      phone_number: user.phone ?? undefined,
    },
    recipientLabel: user.phone || user.email || `user #${user.id}`,
    bookingId,
    providerId: b.provider_id,
    data: {
      name: p.name,
      booking_code: b.booking_code,
      service: b.service_name,
      customer: b.customer_name,
      slot_date: slotDate(b.slot_date),
      slot_time: slotTime(b.slot_time),
      address: b.address,
      locality: b.locality,
      amount: Number(b.total_price),
    },
  });
}

const inr = (v) => `₹${Number(v || 0).toLocaleString("en-IN")}`;

/** Human-readable feed copy for each lifecycle event (used by the in-app centre). */
function messageFor(event, data) {
  const when = data.slot_date && data.slot_time ? `${data.slot_date} at ${data.slot_time}` : data.slot_date || "";
  switch (event) {
    case "booking-confirmed":
      return {
        title: `Booking confirmed · ${data.booking_code ?? ""}`,
        body: `Your ${data.service ?? "service"} with ${data.provider ?? "a verified professional"} is confirmed${when ? ` for ${when}` : ""}.`,
        link: "/bookings",
      };
    case "new-job-assigned":
      return {
        title: `New job · ${data.booking_code ?? ""}`,
        body: `${data.service ?? "Service"}${data.address ? ` at ${data.address}` : ""}${when ? ` on ${when}` : ""}.`,
        link: "/dashboard",
      };
    case "slot-reminder":
      return {
        title: `Reminder · ${data.service ?? "Your service"}${when ? ` · ${when}` : ""}`,
        body:
          data.reminder === "2h"
            ? `${data.provider ?? "Your professional"} arrives in about 2 hours — ${data.address ?? "your address"}.`
            : `${data.provider ?? "Your professional"} will call before arriving at ${data.address ?? "your address"}.`,
        link: "/bookings",
      };
    case "arrival-otp":
      return {
        title: `${data.provider ?? "Your pro"} is at your door`,
        body: "Enter the 6-digit code from your SMS to confirm arrival — the code is never shown here, check your phone.",
        link: "/bookings",
      };
    case "job-completed":
      return {
        title: `Job completed · ${data.service ?? ""}`,
        body: `${data.provider ?? "Your pro"} finished your ${data.service ?? "service"}. Please rate your experience.`,
        link: "/bookings",
      };
    case "payment-receipt":
      return {
        title: `Payment received · ${data.booking_code ?? ""}`,
        body: `We received ${inr(data.amount)} for your ${data.service ?? "service"}.`,
        link: "/bookings",
      };
    default:
      return { title: event, body: "", link: "/bookings" };
  }
}

/** Core send: audit row first (instant, local), then dispatch to Knock. */
async function notify(event, { recipient, recipientLabel, bookingId, providerId, data }) {
  const msg = messageFor(event, data);
  let id = null;
  try {
    const log = await query(
      `INSERT INTO notifications (booking_id, user_id, provider_id, event, channel, recipient, status, title, body, link)
       VALUES ($1,$2,$3,$4,'sms,whatsapp,email',$5,'queued',$6,$7,$8) RETURNING id`,
      [
        bookingId ?? null,
        recipient?.id ? Number(recipient.id) : null,
        providerId ?? null,
        event,
        recipientLabel ?? null,
        msg.title,
        msg.body,
        msg.link,
      ]
    );
    id = log.rows[0].id;
  } catch (e) {
    // The audit insert failed — nothing else to do; never propagate to callers.
    console.warn(`[notify] ${event} audit insert failed:`, e.message);
    return { id: null, status: "failed" };
  }

  const client = await getKnock();
  if (!client) {
    await query(`UPDATE notifications SET status = 'skipped' WHERE id = $1`, [id]);
    console.info(`[notify] ${event} → ${recipientLabel} (no KNOCK_API_KEY — skipped)`);
    return { id, status: "skipped" };
  }

  try {
    const send = client.workflows.trigger(event, { recipients: [recipient], data });
    await Promise.race([
      send,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Knock request timed out")), SEND_TIMEOUT_MS)
      ),
    ]);
    await query(`UPDATE notifications SET status = 'sent' WHERE id = $1`, [id]);
    return { id, status: "sent" };
  } catch (e) {
    const msg = (e?.message || String(e)).slice(0, 500);
    console.warn(`[notify] ${event} → ${recipientLabel} failed:`, msg);
    await query(`UPDATE notifications SET status = 'failed', error = $1 WHERE id = $2`, [msg, id]);
    return { id, status: "failed" };
  }
}
