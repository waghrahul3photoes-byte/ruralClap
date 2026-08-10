// ruralClap — coverage gating & partner applications tests (node:test).
//
// The map-drawn service areas gate where customers can book: degenerate shapes
// are rejected, bookings inside are accepted, outside are hard-blocked, the
// exact-address pin wins over the locality centre, auto-match prefers covering
// pros and empty coverage = serves anywhere. Plus the become-pro application
// flow. Each file boots its own throwaway Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, localDate, teardownTest } from "./helpers.mjs";

let server;
let dbName;
let req;
let customerToken = "";
let proToken = "";
let queryFn;

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
  customerToken = ctx.customerToken;
  proToken = ctx.proToken;
  queryFn = ctx.query;
});

after(async () => {
  await teardownTest({ server, dbName });
});

/* ---------- coverage gating & become-pro ---------- */

describe("coverage gating & applications", () => {
  test("pro coverage areas gate where customers can book", async () => {
    const { ringAround } = await import("../lib/geo.mjs");
    const dayAfter = localDate(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000));
    const rahul = await queryFn(`SELECT id FROM providers WHERE name = 'Rahul Wagh'`);
    const rahulId = rahul.rows[0].id;

    // Degenerate polygons are rejected before they reach the DB.
    const bad = await req("/providers/me/coverage", {
      method: "PUT",
      token: proToken,
      body: { coverage: [{ type: "Polygon", coordinates: [[[73.8, 20.0], [73.9, 20.0]]] }] },
    });
    assert.equal(bad.status, 400, "degenerate polygon rejected");

    // Rahul draws a small box around Ambad (his home base).
    const ambadRing = ringAround(20.0035, 73.816, 0.015);
    const box = { type: "Polygon", coordinates: [ambadRing] };
    const saved = await req("/providers/me/coverage", {
      method: "PUT",
      token: proToken,
      body: { coverage: [box] },
    });
    assert.equal(saved.status, 200, "coverage saved");
    assert.ok(saved.data.service_areas.includes("ambad"), "Ambad derived as covered");
    assert.ok(!saved.data.service_areas.includes("panchavati"), "Panchavati not covered");

    const sw = await queryFn(`SELECT id FROM services WHERE slug = 'switchboard-wiring'`);
    const swId = sw.rows[0].id;

    // Booking inside the drawn area → accepted, and the resolved point is stored.
    const inArea = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "09:00", locality: "Ambad", address: "1 Ambad Coverage Test", paymentMethod: "cod" },
    });
    assert.equal(inArea.status, 201, "booking inside coverage accepted");
    assert.ok(inArea.data.booking.lat, "resolved booking point stored");

    // Booking outside the drawn area → hard server block (the UI only warns first).
    const out = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "10:00", locality: "Panchavati", address: "2 Panchavati Coverage Test", paymentMethod: "cod" },
    });
    assert.equal(out.status, 400, "booking outside coverage refused");
    assert.match(out.data.error, /doesn't serve/i, "refusal names the pro");

    // Exact-address pin beats the locality centre: pin inside → accepted, pin
    // outside (even with a covered locality) → refused, bad pin → rejected.
    const pinIn = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "14:00", locality: "Ambad", lat: 20.005, lng: 73.82, address: "6 Pin In", paymentMethod: "cod" },
    });
    assert.equal(pinIn.status, 201, "pin inside coverage accepted");
    assert.ok(pinIn.data.booking.lat > 0, "exact pin stored on the booking");

    // Ambad's centre is inside Rahul's box, but this exact pin is outside it —
    // the pin must win, proving coverage is checked against the exact address.
    const pinOut = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "15:00", locality: "Ambad", lat: 20.03, lng: 73.79, address: "7 Pin Out", paymentMethod: "cod" },
    });
    assert.equal(pinOut.status, 400, "exact pin outside coverage refused despite locality centre inside");

    const badPin = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "17:00", locality: "Ambad", lat: 999, lng: 73.8, address: "8 Bad Pin", paymentMethod: "cod" },
    });
    assert.equal(badPin.status, 400, "invalid pin coordinates rejected");

    // The availability hint honours the pin too.
    const avOut = await req(`/availability?providerId=${rahulId}&date=${dayAfter}&lat=20.03&lng=73.79`);
    const avIn = await req(`/availability?providerId=${rahulId}&date=${dayAfter}&lat=20.005&lng=73.82`);
    assert.equal(avOut.data.coversLocality, false, "availability: pin outside → not covered");
    assert.equal(avIn.data.coversLocality, true, "availability: pin inside → covered");

    // Auto-match at Ambad → Rahul, the only switchboard pro covering Ambad.
    const auto = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: swId, slotDate: dayAfter, slotTime: "11:00", locality: "Ambad", address: "3 Ambad Auto", paymentMethod: "cod" },
    });
    assert.equal(auto.status, 201, "auto-match assigned a covering pro");
    assert.equal(auto.data.booking.provider_id, rahulId, "the covering pro was assigned");

    // Auto-match where nobody covers the locality → 409 with an honest message.
    const none = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: swId, slotDate: dayAfter, slotTime: "12:00", locality: "Satpur MIDC", address: "4 Satpur Auto", paymentMethod: "cod" },
    });
    assert.equal(none.status, 409, "no covering pro → 409");
    assert.match(none.data.error, /covers/i);

    // Empty coverage = serves anywhere (legacy behaviour for existing pros).
    const cleared = await req("/providers/me/coverage", { method: "PUT", token: proToken, body: { coverage: [] } });
    assert.equal(cleared.status, 200, "coverage cleared");
    const anywhere = await req("/bookings", {
      method: "POST", token: customerToken,
      body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "13:00", locality: "Panchavati", address: "5 Post-Clear", paymentMethod: "cod" },
    });
    assert.equal(anywhere.status, 201, "empty coverage accepts anywhere");

    // Held (suspended) pros can't change coverage.
    await queryFn(`UPDATE providers SET status = 'suspended' WHERE id = $1`, [rahulId]);
    const held = await req("/providers/me/coverage", { method: "PUT", token: proToken, body: { coverage: [box] } });
    assert.equal(held.status, 403, "held pro cannot change coverage");
    await queryFn(`UPDATE providers SET status = 'active' WHERE id = $1`, [rahulId]);
  });

  test("application stores the applicant's chosen catalog services", async () => {
    // The apply form picks real services (ids from the catalog), not categories.
    const catalog = await req("/services");
    assert.ok(catalog.data.length > 0, "catalog non-empty");
    const svc = catalog.data[0];

    const ok = await req("/providers/apply", {
      method: "POST",
      body: {
        name: "Smoke Applicant",
        phone: "9999988888",
        locality: "Ambad",
        experienceYears: 3,
        serviceIds: [svc.id],
      },
    });
    assert.equal(ok.status, 201, "application accepted with a valid service");
    assert.deepEqual(ok.data.provider.service_ids, [svc.id], "service_ids stored exactly as chosen");

    const empty = await req("/providers/apply", {
      method: "POST",
      body: { name: "No Services", phone: "9999977777", locality: "Nashik Road", serviceIds: [] },
    });
    assert.equal(empty.status, 400, "empty service list rejected");

    const bogus = await req("/providers/apply", {
      method: "POST",
      body: { name: "Bad Services", phone: "9999966666", locality: "CIDCO", serviceIds: [99999999] },
    });
    assert.equal(bogus.status, 400, "unknown service id rejected");
  });
});
