// Razorpay checkout: public config, order creation and signature verification.
import { query } from "../db.mjs";
import { authRequired } from "../auth.mjs";
import { paymentsEnabled, razorpay, verifyPaymentSignature } from "../payments.mjs";
import { createRouter } from "./wrap.mjs";
import { orderLimiter } from "../lib/ratelimit.mjs";
import { notifyCustomer } from "../lib/notify.mjs";

const api = createRouter();

/* ---------- payments (Razorpay) ---------- */

// Public config so the UI can hide online payment until keys are configured.
api.get("/payments/config", (_req, res) => {
  res.json({ enabled: paymentsEnabled(), keyId: process.env.RAZORPAY_KEY_ID || null });
});

// Creates a Razorpay Order for an existing confirmed booking (amount in paise).
api.post("/payments/create-order", authRequired, orderLimiter, async (req, res) => {
  if (!paymentsEnabled()) {
    return res.status(503).json({ error: "Online payments are not configured yet. Please pay after the service." });
  }
  const { bookingId } = req.body || {};
  const booking = await query(`SELECT * FROM bookings WHERE id = $1 AND user_id = $2`, [bookingId, req.user.id]);
  if (booking.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  const b = booking.rows[0];
  if (b.payment_status === "paid") return res.status(409).json({ error: "This booking is already paid." });
  if (b.status !== "confirmed") return res.status(400).json({ error: "Payment is only available for confirmed bookings." });

  const rzp = razorpay();
  let order;
  try {
    order = await rzp.orders.create({
      amount: b.total_price * 100, // Razorpay expects the smallest currency unit (paise)
      currency: "INR",
      receipt: b.booking_code,
      notes: { booking_id: String(b.id), booking_code: b.booking_code },
    });
  } catch (e) {
    console.error("[ruralclap] razorpay order failed:", e?.error?.description || e.message);
    return res.status(502).json({ error: "Could not start the payment. Please try again in a moment." });
  }

  await query(`UPDATE bookings SET razorpay_order_id = $1 WHERE id = $2`, [order.id, b.id]);
  res.json({ orderId: order.id, amount: order.amount, currency: order.currency, keyId: process.env.RAZORPAY_KEY_ID });
});

// Verifies the payment signature returned by the checkout handler and marks the booking paid.
api.post("/payments/verify", authRequired, async (req, res) => {
  const { bookingId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (!bookingId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ error: "Missing payment verification details." });
  }
  const booking = await query(`SELECT * FROM bookings WHERE id = $1 AND user_id = $2`, [bookingId, req.user.id]);
  if (booking.rowCount === 0) return res.status(404).json({ error: "Booking not found" });
  const b = booking.rows[0];
  if (b.razorpay_order_id && b.razorpay_order_id !== razorpay_order_id) {
    return res.status(400).json({ error: "Order mismatch. Please retry the payment." });
  }
  if (!verifyPaymentSignature({ order_id: razorpay_order_id, payment_id: razorpay_payment_id }, razorpay_signature)) {
    return res.status(400).json({ error: "Payment verification failed. If money was deducted it will be refunded automatically." });
  }
  await query(
    `UPDATE bookings SET payment_status = 'paid', payment_method = 'card', razorpay_payment_id = $1 WHERE id = $2`,
    [razorpay_payment_id, b.id]
  );
  // Payment receipt alert — fire-and-forget (audited in the notifications table).
  notifyCustomer("payment-receipt", b.id, { paid_online: true }).catch(() => {});
  res.json({ ok: true, bookingId: b.id });
});

export default api;
