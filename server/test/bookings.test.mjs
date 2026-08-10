// ruralClap — bookings domain tests (node:test).
//
// Booking creation integrity: auto-assignment, the atomic slot guard and the
// 2-hour free-cancellation window, plus the client-side pagination cap. Each
// file boots its own throwaway Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, localDate, localTime, teardownTest, tomorrow } from "./helpers.mjs";

let server;
let dbName;
let req;
let adminToken = "";
let customerToken = "";
let proToken = "";
let customerId = 0;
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
  proToken = ctx.proToken;
  customerId = ctx.customerId;
  svcId = ctx.svcId;
  proId = ctx.proId;
  queryFn = ctx.query;
});

after(async () => {
  await teardownTest({ server, dbName });
});

/* ---------- booking integrity (#1 atomic slots, #2 cancel window) ---------- */

describe("booking integrity", () => {
  test("booking auto-assigns a verified professional", async () => {
    const r = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: {
        serviceId: svcId,
        slotDate: tomorrow,
        slotTime: "09:00",
        locality: "Gangapur Road", // Amit Deshmukh's seeded coverage area
        address: "42 Shivaji Nagar, Gangapur Road",
        paymentMethod: "cod",
      },
    });
    assert.equal(r.status, 201, "booking created");
    assert.ok(r.data.booking.provider_id, "a professional was assigned");
  });

  test("same pro + slot is rejected atomically (no double-booking)", async () => {
    const first = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "14:00", address: "1 College Road", paymentMethod: "cod" },
    });
    assert.equal(first.status, 201, "first booking wins the slot");

    const second = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "14:00", address: "2 College Road", paymentMethod: "cod" },
    });
    assert.equal(second.status, 409, "second booking for the same slot is refused");
  });

  test("cancel enforces the 2-hour free-cancellation window", async () => {
    // Far-future booking → free cancellation.
    const future = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "16:00", address: "3 College Road", paymentMethod: "cod" },
    });
    assert.equal(future.status, 201, "future booking created");
    const cancelled = await req(`/bookings/${future.data.booking.id}/cancel`, { method: "POST", token: customerToken });
    assert.equal(cancelled.status, 200, "future booking cancels freely");
    assert.equal(cancelled.data.booking.status, "cancelled");

    // Booking less than 2 hours from the slot → the server must refuse.
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    const near = await queryFn(
      `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price, payment_status, payment_method)
       VALUES ($1,$2,$3,$4,$5,$6,'Ambad','Test 4 Ambad','confirmed',500,'pending','cod') RETURNING id`,
      [`RC-SMOKE-${Date.now().toString(36).toUpperCase()}`, customerId, svcId, proId, localDate(soon), localTime(soon)]
    );
    const late = await req(`/bookings/${near.rows[0].id}/cancel`, { method: "POST", token: customerToken });
    assert.equal(late.status, 400, "late cancel refused");
    assert.match(late.data.error, /2 hours/i, "refusal explains the window");
  });
});

/* ---------- pagination caps ---------- */

describe("pagination caps", () => {
  test("customer bookings list is capped at 100 rows", async () => {
    // Bulk-insert 102 completed bookings for the customer with explicitly
    // staggered created_at (0001 newest → 0102 oldest), so ordering is
    // deterministic regardless of id assignment order. Distinct slot times too;
    // the live-slot unique index only guards confirmed/in_progress anyway.
    await queryFn(
      `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price, payment_status, payment_method, created_at)
       SELECT 'RC-CAP-' || LPAD(g::text, 4, '0'), $1, $2, $3,
              (CURRENT_DATE + 30)::date,
              to_char((time '00:00' + g * interval '1 minute'), 'HH24:MI'),
              'College Road', 'Cap test address ' || g, 'completed', 500, 'paid', 'cod',
              now() - (g - 1) * interval '1 second'
       FROM generate_series(1, 102) AS g`,
      [customerId, svcId, proId]
    );
    const list = await req("/bookings", { token: customerToken });
    assert.equal(list.status, 200, "bookings list loads");
    assert.equal(list.data.length, 100, "list is capped at 100");
    assert.equal(list.data[0].booking_code, "RC-CAP-0001", "newest bulk row is first");
    assert.ok(!list.data.some((b) => b.booking_code === "RC-CAP-0102"), "oldest bulk row is beyond the cap");
  });
});
