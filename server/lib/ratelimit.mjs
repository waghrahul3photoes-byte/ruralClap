// Burst guards for mutating endpoints. Auth already rate-limits login/register;
// these cover the write paths that touch money, the coverage gate or spam-prone
// public forms. Limits are deliberately generous per IP — they exist to stop
// scripted abuse, not to slow down real users.
import rateLimit from "express-rate-limit";

const opts = (windowMs, limit, error) => ({
  windowMs,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error },
});

export const bookingLimiter = rateLimit(
  opts(15 * 60 * 1000, 20, "Too many booking requests — please try again in a few minutes.")
);
export const orderLimiter = rateLimit(
  opts(15 * 60 * 1000, 30, "Too many payment attempts — please try again in a few minutes.")
);
export const applyLimiter = rateLimit(
  opts(60 * 60 * 1000, 5, "Too many applications from this network — please try again later.")
);
// Coverage saves can burst while a pro experiments with shapes — keep the cap high.
export const coverageLimiter = rateLimit(
  opts(10 * 60 * 1000, 60, "Coverage saves are throttled — please wait a moment and try again.")
);
export const payoutLimiter = rateLimit(
  opts(15 * 60 * 1000, 15, "Too many payout actions — please try again later.")
);
export const refundLimiter = rateLimit(
  opts(60 * 60 * 1000, 10, "Too many refund attempts — please try again later.")
);
// Photo uploads are pre-optimized client-side, so the cap just stops scripts.
export const photoLimiter = rateLimit(
  opts(15 * 60 * 1000, 30, "Too many photo uploads — please try again in a few minutes.")
);
// Promo-code checks (validate + apply) are cheap reads; the cap stops code brute-forcing.
export const promoLimiter = rateLimit(
  opts(15 * 60 * 1000, 60, "Too many promo code checks — please try again in a few minutes.")
);
