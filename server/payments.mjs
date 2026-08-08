// ruralClap — Razorpay payments helper.
// Order creation uses the official `razorpay` npm SDK; signature verification
// uses a plain HMAC-SHA256 check (no extra runtime dependency).
import Razorpay from "razorpay";
import crypto from "node:crypto";

export function paymentsEnabled() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

let instance = null;

export function razorpay() {
  if (!paymentsEnabled()) return null;
  if (!instance) {
    instance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return instance;
}

/**
 * Verifies the signature Razorpay Checkout returns in its handler:
 *   signature = HMAC_SHA256(key_secret, `${order_id}|${payment_id}`)
 * Returns true only when the signature matches (i.e. the payment is genuine).
 */
export function verifyPaymentSignature(payload, signature) {
  if (!process.env.RAZORPAY_KEY_SECRET || !signature || !payload?.order_id || !payload?.payment_id) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${payload.order_id}|${payload.payment_id}`)
    .digest("hex");
  return expected === signature;
}
