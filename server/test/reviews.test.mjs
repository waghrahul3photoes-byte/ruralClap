// ruralClap — customer reviews & the pro review feed (node:test).
//
// The rating guardrails (integer 1–5, only on completed bookings, once per
// booking, ownership enforced), the provider aggregate update after a review,
// and the pro's own received-reviews feed. Each file boots its own throwaway
// Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest, tomorrow } from "./helpers.mjs";

let server;
let dbName;
let req;
let queryFn;
let customerToken = "";
let proToken = "";
let svcId = 0;
let proId = 0;

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
  queryFn = ctx.query;
  customerToken = ctx.customerToken;
  proToken = ctx.proToken;
  svcId = ctx.svcId;
  proId = ctx.proId;
});

after(async () => {
  await teardownTest({ server, dbName });
});

/* ---------- customer reviews ---------- */

describe("customer reviews", () => {
  test("only the customer who booked can rate a completed job, once", async () => {
    const b = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: {
        serviceId: svcId,
        providerId: proId,
        slotDate: tomorrow,
        slotTime: "10:00",
        address: "60 Review Test, Nashik",
        paymentMethod: "cod",
      },
    });
    assert.equal(b.status, 201, "booking created");
    const bid = b.data.booking.id;

    // Not completed yet → refused.
    const early = await req(`/bookings/${bid}/review`, {
      method: "POST",
      token: customerToken,
      body: { rating: 5, comment: "Great" },
    });
    assert.equal(early.status, 400, "only completed bookings can be rated");

    // Rating must be an integer 1-5.
    for (const bad of [0, 6, 4.5]) {
      const r = await req(`/bookings/${bid}/review`, {
        method: "POST",
        token: customerToken,
        body: { rating: bad, comment: "x" },
      });
      assert.equal(r.status, 400, `rating ${bad} rejected`);
    }

    await queryFn(`UPDATE bookings SET status = 'completed' WHERE id = $1`, [bid]);

    const ok = await req(`/bookings/${bid}/review`, {
      method: "POST",
      token: customerToken,
      body: { rating: 3, comment: "Average work" },
    });
    assert.equal(ok.status, 201, "review saved");

    // Provider aggregates updated: 2 seeded reviews + this one → avg 4.3.
    const prov = await queryFn(`SELECT rating, reviews_count FROM providers WHERE id = $1`, [proId]);
    assert.equal(prov.rows[0].reviews_count, 3, "review count incremented");
    assert.equal(Number(prov.rows[0].rating), 4.3, "rating is the rounded average");

    // One review per booking.
    const dup = await req(`/bookings/${bid}/review`, {
      method: "POST",
      token: customerToken,
      body: { rating: 5, comment: "Again" },
    });
    assert.equal(dup.status, 409, "duplicate review refused");

    // Someone else's booking is not visible.
    const stranger = await req("/auth/register", {
      method: "POST",
      body: { name: "Review Stranger", email: `revstranger_${Date.now()}@ruralclap.in`, password: "secret-123" },
    });
    assert.equal(stranger.status, 201, "stranger registers");
    const stolen = await req(`/bookings/${bid}/review`, {
      method: "POST",
      token: stranger.data.token,
      body: { rating: 5, comment: "Hijack" },
    });
    assert.equal(stolen.status, 404, "another user cannot review this booking");

    // Unknown booking → 404.
    const missing = await req("/bookings/999999/review", {
      method: "POST",
      token: customerToken,
      body: { rating: 5 },
    });
    assert.equal(missing.status, 404, "unknown booking 404");
  });
});

/* ---------- pro review feed ---------- */

describe("pro review feed", () => {
  test("the pro sees the reviews they received", async () => {
    const denied = await req("/providers/me/reviews", { token: customerToken });
    assert.equal(denied.status, 404, "customers without a linked provider get 404");

    const feed = await req("/providers/me/reviews", { token: proToken });
    assert.equal(feed.status, 200, "pro review feed loads");
    assert.ok(Array.isArray(feed.data) && feed.data.length >= 1, "seeded reviews present");
    const seeded = feed.data.find((r) => r.comment && r.comment.includes("switchboard"));
    assert.ok(seeded, "seeded review appears in the feed");
    assert.equal(seeded.customer_name, "Aarav Deshmukh", "review carries the customer name");
    assert.ok(Number.isInteger(seeded.rating), "rating is an integer");
    assert.ok(seeded.created_at, "review carries a timestamp");
  });
});
