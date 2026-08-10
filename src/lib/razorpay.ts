import { api } from "./api";

export type PayConfig = { enabled: boolean; keyId: string | null };

export type PaymentOrder = {
  orderId: string;
  amount: number; // paise
  currency: string;
  keyId: string;
};

type RazorpayResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color: string };
  handler: (response: RazorpayResponse) => void;
  modal?: { ondismiss?: () => void };
};

let checkoutPromise: Promise<void> | null = null;

/** Lazily loads the Razorpay Checkout script (once per page view). */
export function loadCheckout(): Promise<void> {
  if (typeof window !== "undefined" && (window as { Razorpay?: unknown }).Razorpay) {
    return Promise.resolve();
  }
  if (checkoutPromise) return checkoutPromise;
  checkoutPromise = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      checkoutPromise = null;
      reject(new Error("Could not load the payment gateway. Please try again."));
    };
    document.body.appendChild(s);
  });
  return checkoutPromise;
}

export function fetchPayConfig(): Promise<PayConfig> {
  return api<PayConfig>("/payments/config");
}

/**
 * Opens the Razorpay Checkout for an already-confirmed booking.
 * - onPaid:    payment succeeded AND the server verified the signature
 * - onNotPaid: checkout dismissed or payment failed (booking stays pay-later)
 */
export async function payBookingOnline(opts: {
  bookingId: number;
  amount: number;
  prefill?: { name?: string; email?: string; contact?: string };
  onPaid: (bookingId: number) => void | Promise<void>;
  onNotPaid: () => void;
}): Promise<void> {
  const order = await api<PaymentOrder>("/payments/create-order", {
    method: "POST",
    body: { bookingId: opts.bookingId },
  });
  await loadCheckout();

  const options: RazorpayOptions = {
    key: order.keyId,
    amount: order.amount,
    currency: order.currency,
    name: "ruralClap",
    description: "Home services booking",
    order_id: order.orderId,
    prefill: opts.prefill,
    theme: { color: "#2c714b" },
    handler: async (response: RazorpayResponse) => {
      await api("/payments/verify", {
        method: "POST",
        body: { bookingId: opts.bookingId, ...response },
      });
      await opts.onPaid(opts.bookingId);
    },
    modal: { ondismiss: () => opts.onNotPaid() },
  };

  const ctor = (
    window as unknown as {
      Razorpay: new (o: RazorpayOptions) => { on: (e: string, cb: () => void) => void; open: () => void };
    }
  ).Razorpay;
  const rzp = new ctor(options);
  rzp.on("payment.failed", () => opts.onNotPaid());
  rzp.open();
}
