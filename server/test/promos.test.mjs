// ruralClap — promo codes tests (node:test).
//
// Admin CRUD, live customer validation (percent/flat, min booking value,
// per-user and global caps) and the booking-time discount snapshot. Each file
// boots its own throwaway Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest, tomorrow } from "./helpers.mjs";

let server;
let dbName;
let req;
let adminToken = "";
let customerToken = "";
let svcId = 0;
let proId = 0;
let queryFn;

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
  adminToken = ctx.adminToken;
  customerToken = ctx.customerToken;
  svcId = ctx.svcId;
  proId = ctx.proId;
  queryFn = ctx.query;
});

after(async () => {
  await teardownTest({ server, dbName });
});

/* ---------- promo codes ---------- */

describe("promos", () => {
  test("promo codes: admin CRUD, validation and booking discount", async () => {
    // Admin creates a 10% code with a per-user limit and a total usage cap.
    const created = await req("/admin/promos", {
      method: "POST",
      token: adminToken,
      body: { code: "RC10", kind: "percent", value: 10, perUserLimit: 1, usageLimit: 5 },
    });
    assert.equal(created.status, 201, "admin creates a promo code");
    const promoId = created.data.promo.id;

    const dup = await req("/admin/promos", {
      method: "POST", token: adminToken,
      body: { code: "RC10", kind: "percent", value: 5 },
    });
    assert.equal(dup.status, 400, "duplicate code rejected");

    const list = await req("/admin/promos", { token: adminToken });
    assert.ok(list.data.some((p) => p.code === "RC10"), "promo appears in the admin list");

    // Flat code with a minimum booking value — covers min + flat kind.
    const flat = await req("/admin/promos", {
      method: "POST", token: adminToken,
      body: { code: "RC50", kind: "flat", value: 50, minBookingValue: 2000 },
    });
    assert.equal(flat.status, 201, "admin creates a flat code");

    // Customers validate against their order amount (auth required, rate-limited).
    const valid = await req("/promos/validate", {
      method: "POST", token: customerToken, body: { code: "RC10", amount: 1000 },
    });
    assert.equal(valid.status, 200, "customer validates a code");
    assert.equal(valid.data.discount, 100, "10% of 1000");
    const under = await req("/promos/validate", {
      method: "POST", token: customerToken, body: { code: "RC50", amount: 1000 },
    });
    assert.equal(under.status, 400, "min booking value enforced");
    const over = await req("/promos/validate", {
      method: "POST", token: customerToken, body: { code: "RC50", amount: 3000 },
    });
    assert.equal(over.status, 200, "flat code applies over the minimum");
    assert.equal(over.data.discount, 50, "flat discount amount");
    const anon = await req("/promos/validate", {
      method: "POST", body: { code: "RC10", amount: 1000 },
    });
    assert.equal(anon.status, 401, "validation requires auth");

    // Booking with the promo: discounted total + snapshot on the booking row.
    const priceRow = await queryFn(`SELECT price FROM services WHERE id = $1`, [svcId]);
    const basePrice = Number(priceRow.rows[0].price);
    const expectedDiscount = Math.round((basePrice * 10) / 100);
    const booking = await req("/bookings", {
      method: "POST", token: customerToken,
      body: {
        serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "10:00",
        locality: "College Road", address: "12 Promo Test, College Road",
        paymentMethod: "cod", promoCode: "RC10",
      },
    });
    assert.equal(booking.status, 201, "booking with promo created");
    assert.equal(Number(booking.data.booking.total_price), basePrice - expectedDiscount, "total is discounted");
    assert.equal(booking.data.booking.promo_code, "RC10", "code snapshotted on the booking");
    assert.equal(Number(booking.data.booking.discount_amount), expectedDiscount, "discount snapshotted");
    assert.equal(Number(booking.data.booking.original_price), basePrice, "original price snapshotted");

    // Second use by the same customer is refused (per-user limit).
    const again = await req("/bookings", {
      method: "POST", token: customerToken,
      body: {
        serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "10:30",
        locality: "College Road", address: "13 Promo Test, College Road",
        paymentMethod: "cod", promoCode: "RC10",
      },
    });
    assert.equal(again.status, 400, "per-user limit refuses a second use");
    assert.match(again.data.error, /already used/i, "refusal explains the per-user limit");

    // Admin can deactivate the code — validation then refuses it.
    const off = await req(`/admin/promos/${promoId}/active`, {
      method: "POST", token: adminToken, body: { active: false },
    });
    assert.equal(off.status, 200, "admin deactivates the code");
    const dead = await req("/promos/validate", {
      method: "POST", token: customerToken, body: { code: "RC10", amount: 1000 },
    });
    assert.equal(dead.status, 400, "deactivated code refuses validation");
  });
});
