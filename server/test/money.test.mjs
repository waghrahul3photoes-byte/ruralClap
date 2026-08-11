// ruralClap — money-path tests (node:test).
//
// The highest-stakes routes, end to end: the payout lifecycle (request →
// admin approve → mark paid, with balance/minimum guards), the Razorpay
// endpoints (config, create-order, signature verify — all exercised without
// real keys, so they prove the guard rails), and the pro job-status transition
// guards (valid transitions, invalid statuses, held pros, ownership). Each
// file boots its own throwaway Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest, tomorrow } from "./helpers.mjs";

let server;
let dbName;
let base = "";
let req;
let adminToken = "";
let customerToken = "";
let proToken = "";
let svcId = 0;
let queryFn;

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  base = ctx.base;
  req = ctx.req;
  adminToken = ctx.adminToken;
  customerToken = ctx.customerToken;
  proToken = ctx.proToken;
  svcId = ctx.svcId;
  queryFn = ctx.query;
});

after(async () => {
  await teardownTest({ server, dbName });
});

/* ---------- demo seed ledger coherence ---------- */

describe("demo seed ledger", () => {
  test("the demo pro's earnings always cover their payouts", async () => {
    // The seed's own comment promises "earnings must cover withdrawals" — the
    // demo dashboard must never show a negative available balance. Runs before
    // the payout-lifecycle test clears the ledger, so it guards the seed data.
    const stats = await req("/providers/me/stats", { token: proToken });
    assert.equal(stats.status, 200, "stats load");
    assert.ok(
      stats.data.available_balance >= 0,
      `demo pro has a non-negative available balance (₹${stats.data.available_balance})`
    );
    assert.equal(
      stats.data.available_balance,
      stats.data.earnings - stats.data.withdrawn,
      "available balance is earned keep minus paid-out amount"
    );
    assert.ok(stats.data.earnings >= stats.data.withdrawn, "earnings cover withdrawals");
  });
});

/* ---------- payments (Razorpay, key-less guard rails) ---------- */

describe("payments", () => {
  test("config reports disabled without keys and create-order refuses", async () => {
    const cfg = await req("/payments/config");
    assert.equal(cfg.status, 200, "config is public");
    assert.equal(cfg.data.enabled, false, "no RAZORPAY keys → payments disabled");
    assert.equal(cfg.data.keyId, null, "no key id exposed");

    // A confirmed booking owned by the customer.
    const b = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, slotDate: tomorrow, slotTime: "09:00", address: "50 Pay Test, Nashik", paymentMethod: "cod" },
    });
    assert.equal(b.status, 201, "booking created");
    const bid = b.data.booking.id;

    // create-order without keys → 503, never a silent success.
    const order = await req("/payments/create-order", { method: "POST", token: customerToken, body: { bookingId: bid } });
    assert.equal(order.status, 503, "create-order refuses without gateway keys");

    // Auth guard: anonymous requests are rejected before anything else.
    const anon = await req("/payments/create-order", { method: "POST", body: { bookingId: bid } });
    assert.equal(anon.status, 401, "order creation requires auth");
  });

  test("payment verification rejects missing, forged and foreign signatures", async () => {
    // Missing fields → 400.
    const missing = await req("/payments/verify", { method: "POST", token: customerToken, body: { bookingId: 1 } });
    assert.equal(missing.status, 400, "missing verification fields rejected");

    // A forged signature (no secret configured → HMAC can never match) → 400.
    const forged = await req("/payments/verify", {
      method: "POST",
      token: customerToken,
      body: {
        bookingId: 1,
        razorpay_order_id: "order_fake",
        razorpay_payment_id: "pay_fake",
        razorpay_signature: "not-a-real-signature",
      },
    });
    assert.equal(forged.status, 400, "forged signature rejected");

    // Someone else's booking → 404 (ownership is enforced server-side).
    const other = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, slotDate: tomorrow, slotTime: "09:30", address: "51 Pay Test, Nashik", paymentMethod: "cod" },
    });
    assert.equal(other.status, 201, "a booking exists to attack");
    const otherId = other.data.booking.id;

    const stranger = await req("/auth/register", {
      method: "POST",
      body: { name: "Pay Stranger", email: `paystranger_${Date.now()}@ruralclap.in`, password: "secret-123" },
    });
    assert.equal(stranger.status, 201, "stranger registers");
    const stolen = await req("/payments/verify", {
      method: "POST",
      token: stranger.data.token,
      body: {
        bookingId: otherId,
        razorpay_order_id: "order_fake",
        razorpay_payment_id: "pay_fake",
        razorpay_signature: "x",
      },
    });
    assert.equal(stolen.status, 404, "another user's booking is not visible");
  });
});

/* ---------- payout lifecycle ---------- */

describe("payout lifecycle", () => {
  test("payout request → admin approve → mark paid, with balance guards", async () => {
    // The pro's own linked provider; complete a job so there is earnings to withdraw.
    const me = await req("/providers/me", { token: proToken });
    assert.equal(me.status, 200, "pro profile resolves");
    const pid = me.data.id;

    // The seed ships demo payout rows (internally consistent, but present) —
    // clear them so the balance math below starts from a clean slate
    // (withdrawn = 0, pending = 0).
    await queryFn(`DELETE FROM payouts WHERE provider_id = $1`, [pid]);

    const b = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, providerId: pid, slotDate: tomorrow, slotTime: "19:00", address: "52 Payout Test, Nashik", paymentMethod: "cod" },
    });
    assert.equal(b.status, 201, "booking created for the pro");
    const done = await req(`/providers/me/bookings/${b.data.booking.id}/status`, {
      method: "POST", token: proToken, body: { status: "completed" },
    });
    assert.equal(done.status, 200, "pro completes the job");

    const stats = await req("/providers/me/stats", { token: proToken });
    assert.equal(stats.status, 200, "stats load");
    const available = stats.data.available_balance;
    assert.equal(stats.data.pending_withdrawals, 0, "demo payouts cleared — nothing pending");
    assert.ok(available >= 100, `available balance (₹${available}) supports a withdrawal`);
    const keep = available;

    // Guards first: below the ₹100 minimum, and more than the balance.
    const tiny = await req("/providers/me/payouts", { method: "POST", token: proToken, body: { amount: 50 } });
    assert.equal(tiny.status, 400, "below-minimum withdrawal refused");
    assert.match(tiny.data.error, /100/, "refusal explains the minimum");

    const greedy = await req("/providers/me/payouts", { method: "POST", token: proToken, body: { amount: available + 1_000_000 } });
    assert.equal(greedy.status, 400, "over-balance withdrawal refused");
    assert.match(greedy.data.error, /balance/i, "refusal explains the balance");

    // A valid request → 201, pending in the pro's own history.
    const request = await req("/providers/me/payouts", { method: "POST", token: proToken, body: { amount: keep } });
    assert.equal(request.status, 201, "withdrawal requested");
    const payoutId = request.data.payout.id;
    assert.equal(request.data.payout.status, "requested");

    const mine = await req("/providers/me/payouts", { token: proToken });
    assert.equal(mine.status, 200, "pro payout history loads");
    assert.ok(mine.data.payouts.some((p) => p.id === payoutId), "request appears in the pro's history");
    assert.ok(mine.data.pendingAmount >= keep, "pending amount reflects the open request");

    // Customers cannot touch the admin queue.
    const denied = await req("/admin/payouts", { token: customerToken });
    assert.equal(denied.status, 403, "customer blocked from the payout queue");
    const deniedAction = await req(`/admin/payouts/${payoutId}/status`, {
      method: "POST", token: customerToken, body: { status: "approved" },
    });
    assert.equal(deniedAction.status, 403, "customer blocked from approving payouts");

    // Admin sees the request, approves it, then marks it paid.
    const queue = await req("/admin/payouts", { token: adminToken });
    assert.equal(queue.status, 200, "admin queue loads");
    const row = queue.data.find((p) => p.id === payoutId);
    assert.ok(row, "admin sees the request");
    assert.equal(row.provider_name, me.data.name, "queue rows carry the pro's name");
    assert.equal(row.provider_locality, me.data.locality, "queue rows carry the pro's locality");

    const approved = await req(`/admin/payouts/${payoutId}/status`, {
      method: "POST", token: adminToken, body: { status: "approved", note: "verified" },
    });
    assert.equal(approved.status, 200, "admin approves");
    assert.equal(approved.data.payout.status, "approved");
    assert.equal(approved.data.payout.admin_note, "verified", "note persisted");

    const paid = await req(`/admin/payouts/${payoutId}/status`, {
      method: "POST", token: adminToken, body: { status: "paid" },
    });
    assert.equal(paid.status, 200, "admin marks paid");
    assert.equal(paid.data.payout.status, "paid");

    // After payment, the pending amount drops to zero.
    const after = await req("/providers/me/payouts", { token: proToken });
    assert.equal(after.data.pendingAmount, 0, "no pending withdrawals after payment");
    assert.ok(after.data.payouts.some((p) => p.id === payoutId && p.status === "paid"), "history shows the paid payout");

    // Invalid statuses are rejected outright.
    const invalid = await req(`/admin/payouts/${payoutId}/status`, {
      method: "POST", token: adminToken, body: { status: "cancelled" },
    });
    assert.equal(invalid.status, 400, "unknown payout status rejected");
  });

  test("held professionals cannot request withdrawals", async () => {
    const me = await req("/providers/me", { token: proToken });
    const pid = me.data.id;
    await queryFn(`UPDATE providers SET status = 'suspended' WHERE id = $1`, [pid]);
    try {
      const r = await req("/providers/me/payouts", { method: "POST", token: proToken, body: { amount: 200 } });
      assert.equal(r.status, 403, "held pro cannot withdraw");
    } finally {
      await queryFn(`UPDATE providers SET status = 'active' WHERE id = $1`, [pid]);
    }
  });
});

/* ---------- pro job status transitions ---------- */

describe("pro job status transitions", () => {
  test("valid lifecycle, invalid statuses and ownership are enforced", async () => {
    const me = await req("/providers/me", { token: proToken });
    assert.equal(me.status, 200, "pro profile resolves");
    const pid = me.data.id;

    const b = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, providerId: pid, slotDate: tomorrow, slotTime: "11:30", address: "53 Job Test, Nashik", paymentMethod: "cod" },
    });
    assert.equal(b.status, 201, "booking created");
    const bid = b.data.booking.id;

    // Invalid status → 400.
    const invalid = await req(`/providers/me/bookings/${bid}/status`, {
      method: "POST", token: proToken, body: { status: "accepted" },
    });
    assert.equal(invalid.status, 400, "invalid status rejected");

    // Someone else's job can't be touched: a second pro's token on this booking.
    const otherPro = await req("/providers/apply", {
      method: "POST",
      body: { name: "Other Pro", phone: "9999955555", locality: "Ambad", experienceYears: 5, serviceIds: [svcId] },
    });
    assert.equal(otherPro.status, 201, "a second provider exists");
    const otherToken = await req("/auth/register", {
      method: "POST",
      body: { name: "Other Pro User", email: `otherpro_${Date.now()}@ruralclap.in`, password: "secret-123" },
    });
    assert.equal(otherToken.status, 201, "second pro user registers");
    await queryFn(`UPDATE providers SET user_id = $1 WHERE id = $2`, [otherToken.data.user.id, otherPro.data.provider.id]);

    const stranger = await req(`/providers/me/bookings/${bid}/status`, {
      method: "POST", token: otherToken.data.token, body: { status: "in_progress" },
    });
    assert.equal(stranger.status, 400, "another pro cannot update this job");

    // Legit flow: start → complete.
    const start = await req(`/providers/me/bookings/${bid}/status`, {
      method: "POST", token: proToken, body: { status: "in_progress" },
    });
    assert.equal(start.status, 200, "pro starts the job");
    assert.equal(start.data.booking.status, "in_progress");

    const complete = await req(`/providers/me/bookings/${bid}/status`, {
      method: "POST", token: proToken, body: { status: "completed" },
    });
    assert.equal(complete.status, 200, "pro completes the job");
    assert.equal(complete.data.booking.status, "completed");

    // Completed jobs are terminal: re-completing is refused.
    const again = await req(`/providers/me/bookings/${bid}/status`, {
      method: "POST", token: proToken, body: { status: "completed" },
    });
    assert.equal(again.status, 400, "completed job cannot be re-completed");

    // Cancelled jobs are terminal too.
    const c = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, providerId: pid, slotDate: tomorrow, slotTime: "12:00", address: "54 Job Test, Nashik", paymentMethod: "cod" },
    });
    assert.equal(c.status, 201, "another booking created");
    const cancelled = await req(`/bookings/${c.data.booking.id}/cancel`, { method: "POST", token: customerToken });
    assert.equal(cancelled.status, 200, "booking cancelled by the customer");
    const startCancelled = await req(`/providers/me/bookings/${c.data.booking.id}/status`, {
      method: "POST", token: proToken, body: { status: "in_progress" },
    });
    assert.equal(startCancelled.status, 400, "cancelled job cannot be started");
  });
});

/* ---------- pro earnings export ---------- */

describe("pro earnings export", () => {
  test("full earnings history downloads as CSV", async () => {
    // Raw fetch — the body is text, not JSON.
    const csvRes = await fetch(base + "/providers/me/earnings/export.csv", {
      headers: { Authorization: `Bearer ${proToken}` },
    });
    assert.equal(csvRes.status, 200, "csv export loads");
    assert.match(csvRes.headers.get("content-type") || "", /text\/csv/, "csv content type");
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("Booking Code") && csvText.includes("You Kept (INR)"), "csv has headers");
    assert.ok(csvText.includes("RC-"), "csv includes a booking row");
  });
});
