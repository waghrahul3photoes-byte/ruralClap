// ruralClap — notifications & commission tests (node:test).
//
// The booking lifecycle is audited end-to-end (booking-confirmed, new-job,
// arrival-otp, job-completed — all skipped without a KNOCK_API_KEY), the
// in-app notification centre exposes feed/unread/read, the pro read state
// persists server-side, and the per-pro commission override wins over the
// service default. (The earnings CSV exports + filtered totals live in
// admin.test.mjs and money.test.mjs — see those files.) These flows share one
// DB because later tests read the audit rows the lifecycle test created. Each
// file boots its own throwaway Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest, tomorrow } from "./helpers.mjs";

let server;
let dbName;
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

/* ---------- booking lifecycle notifications ---------- */

describe("notifications & commission", () => {
  test("booking lifecycle notifications are audited end-to-end", async () => {
    // The pro's own linked provider (notifications to the pro need its user link).
    const me = await req("/providers/me", { token: proToken });
    assert.equal(me.status, 200, "pro profile resolves");
    const myProId = me.data.id;

    // No locality/pin → the coverage gate is skipped, so this works for any pro.
    const b = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, providerId: myProId, slotDate: tomorrow, slotTime: "12:00", address: "21 Notify Test, Nashik", paymentMethod: "cod" },
    });
    assert.equal(b.status, 201, "booking created");
    const bid = b.data.booking.id;

    // Notifications are fire-and-forget — poll the audit table for them.
    const waitForEvents = async (want) => {
      for (let i = 0; i < 30; i++) {
        const rows = await queryFn(`SELECT event, status FROM notifications WHERE booking_id = $1`, [bid]);
        const have = rows.rows.map((r) => r.event);
        if (want.every((w) => have.includes(w))) return rows.rows;
        await new Promise((r) => setTimeout(r, 200));
      }
      return (await queryFn(`SELECT event, status FROM notifications WHERE booking_id = $1`, [bid])).rows;
    };

    const created = await waitForEvents(["booking-confirmed", "new-job-assigned"]);
    assert.ok(created.some((n) => n.event === "booking-confirmed"), "customer gets booking-confirmed");
    assert.ok(created.some((n) => n.event === "new-job-assigned"), "pro gets a new-job alert");

    const start = await req(`/providers/me/bookings/${bid}/status`, {
      method: "POST", token: proToken, body: { status: "in_progress" },
    });
    assert.equal(start.status, 200, "pro starts the job");
    const started = await waitForEvents(["arrival-otp"]);
    assert.ok(started.some((n) => n.event === "arrival-otp"), "customer gets the arrival code on start");

    const done = await req(`/providers/me/bookings/${bid}/status`, {
      method: "POST", token: proToken, body: { status: "completed" },
    });
    assert.equal(done.status, 200, "pro completes the job");
    const finished = await waitForEvents(["job-completed"]);
    assert.ok(finished.some((n) => n.event === "job-completed"), "customer gets job-completed");

    // Without KNOCK_API_KEY every attempt is audited as skipped (dev fallback).
    const all = await queryFn(`SELECT DISTINCT status FROM notifications WHERE booking_id = $1`, [bid]);
    assert.ok(all.rows.every((r) => r.status === "skipped"), "all notifications skipped without a key");
  });

  test("notification centre: feed, unread count and read state", async () => {
    // The lifecycle test left booking-confirmed / arrival-otp / job-completed for
    // the demo customer, and new-job-assigned for the demo pro.
    const feed = await req("/notifications", { token: customerToken });
    assert.equal(feed.status, 200, "feed loads");
    assert.ok(Array.isArray(feed.data) && feed.data.length > 0, "customer has feed items");
    const confirmed = feed.data.find((n) => n.event === "booking-confirmed");
    assert.ok(confirmed, "booking-confirmed is in the feed");
    assert.ok(confirmed.title && confirmed.title.length > 0, "feed item has a title");
    assert.ok(confirmed.body && confirmed.body.length > 0, "feed item has a body");
    assert.equal(confirmed.link, "/bookings", "customer notifications link to bookings");
    assert.ok(Number.isInteger(confirmed.booking_id), "feed item carries the booking id");
    assert.equal(confirmed.read, false, "new notifications are unread");

    const unread = await req("/notifications/unread-count", { token: customerToken });
    assert.equal(unread.status, 200, "unread count loads");
    assert.ok(unread.data.count >= 1, "unread count is >= 1");

    const one = await req(`/notifications/${confirmed.id}/read`, { method: "POST", token: customerToken });
    assert.equal(one.status, 200, "single notification marked read");
    const afterOne = await req("/notifications/unread-count", { token: customerToken });
    assert.equal(afterOne.data.count, unread.data.count - 1, "unread count drops by exactly one");

    const all = await req("/notifications/read", { method: "POST", token: customerToken });
    assert.equal(all.status, 200, "mark-all succeeds");
    const afterAll = await req("/notifications/unread-count", { token: customerToken });
    assert.equal(afterAll.data.count, 0, "nothing left unread");

    // Pros get their own feed with a dashboard link…
    const proFeed = await req("/notifications", { token: proToken });
    assert.equal(proFeed.status, 200);
    const proJob = proFeed.data.find((n) => n.event === "new-job-assigned");
    assert.ok(proJob, "pro sees the new-job alert");
    assert.equal(proJob.link, "/dashboard", "pro notifications link to the dashboard");

    // …and a fresh account never sees another user's rows (ownership).
    const stranger = await req("/auth/register", {
      method: "POST",
      body: { name: "Feed Stranger", email: `stranger_${Date.now()}@ruralclap.in`, password: "secret-123" },
    });
    assert.equal(stranger.status, 201, "stranger registers");
    const strangerFeed = await req("/notifications", { token: stranger.data.token });
    assert.equal(strangerFeed.status, 200);
    assert.equal(strangerFeed.data.length, 0, "stranger has no notifications");
  });

  test("pro notification read state persists server-side", async () => {
    // The lifecycle test booked jobs for the demo pro, so its derived feed is non-empty.
    const before = await req("/providers/me/notifications", { token: proToken });
    assert.equal(before.status, 200, "pro feed loads");
    assert.ok(before.data.length > 0, "demo pro has feed items");
    assert.ok(before.data.every((n) => n.read === false), "feed items start unread");
    assert.ok(before.data.every((n) => Number.isInteger(n.booking_id)), "feed items carry a booking id");

    const mark = await req("/providers/me/notifications/read", { method: "POST", token: proToken });
    assert.equal(mark.status, 200, "mark-all succeeds");

    const after = await req("/providers/me/notifications", { token: proToken });
    assert.equal(after.status, 200);
    assert.ok(after.data.every((n) => n.read === true), "feed items are read after marking");
  });

  test("per-pro commission override wins over the service default", async () => {
    const me = await req("/providers/me", { token: proToken });
    assert.equal(me.status, 200, "pro profile resolves");
    const pid = me.data.id;

    const svcRow = (await queryFn(`SELECT price, commission_percent FROM services WHERE id = $1`, [svcId])).rows[0];
    const basePrice = Number(svcRow.price);
    const svcComm = Number(svcRow.commission_percent ?? 15);

    // Set a per-pro override.
    const set = await req(`/admin/providers/${pid}/commission`, {
      method: "POST", token: adminToken, body: { commissionPercent: 10 },
    });
    assert.equal(set.status, 200, "override set");
    assert.equal(Number(set.data.provider.commission_percent), 10);

    // A booking assigned to them is charged at the override rate.
    const b1 = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: svcId, providerId: pid, slotDate: tomorrow, slotTime: "18:00", address: "21 Override Test, Nashik", paymentMethod: "cod" },
    });
    assert.equal(b1.status, 201, "booking under override created");
    assert.equal(Number(b1.data.booking.platform_fee), Math.round((basePrice * 10) / 100), "fee uses the pro override");

    // Clear the override → the service default applies again.
    const clear = await req(`/admin/providers/${pid}/commission`, {
      method: "POST", token: adminToken, body: { commissionPercent: null },
    });
    assert.equal(clear.status, 200, "override cleared");
    assert.equal(clear.data.provider.commission_percent, null);

    const b2 = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: svcId, providerId: pid, slotDate: tomorrow, slotTime: "18:30", address: "22 Override Test, Nashik", paymentMethod: "cod" },
    });
    assert.equal(b2.status, 201, "booking after clear created");
    assert.equal(
      Number(b2.data.booking.platform_fee),
      Math.round((basePrice * svcComm) / 100),
      "fee falls back to the service default"
    );

    // The stats endpoint exposes the per-booking breakdown for completed jobs
    // (the lifecycle test completed a job for this pro).
    const stats = await req("/providers/me/stats", { token: proToken });
    assert.equal(stats.status, 200, "stats load");
    assert.ok(Array.isArray(stats.data.job_history), "stats carries a per-booking history");
    assert.ok(stats.data.job_history.length >= 1, "completed jobs appear in history");
    for (const r of stats.data.job_history) {
      assert.ok(r.service_name && r.booking_code, "history row has service + code");
      assert.ok(Number.isInteger(r.platform_fee) && r.platform_fee >= 0, "history row has a fee");
      assert.ok(Number(r.total_price) >= Number(r.platform_fee), "keep amount is never negative");
      assert.ok(r.customer_name && r.address, "history row has customer + address for the detail view");
    }

  });
});
