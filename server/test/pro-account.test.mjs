// ruralClap — pro account endpoints (node:test).
//
// The job queue listing (status ordering + resolved customer/service context)
// and profile management (bio, locality, phone, experience, weekly availability,
// private notes — with validation and partial-update semantics). Each file
// boots its own throwaway Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest } from "./helpers.mjs";

let server;
let dbName;
let req;
let queryFn;
let customerToken = "";
let proToken = "";

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
  queryFn = ctx.query;
  customerToken = ctx.customerToken;
  proToken = ctx.proToken;
});

after(async () => {
  await teardownTest({ server, dbName });
});

/* ---------- pro job queue ---------- */

describe("pro job queue", () => {
  test("lists live jobs with in-progress first and full context", async () => {
    const denied = await req("/providers/me/bookings", { token: customerToken });
    assert.equal(denied.status, 404, "customers without a linked provider get 404");

    const queue = await req("/providers/me/bookings", { token: proToken });
    assert.equal(queue.status, 200, "job queue loads");
    assert.ok(Array.isArray(queue.data) && queue.data.length >= 3, "seeded job queue present");
    assert.equal(queue.data[0].status, "in_progress", "in-progress job sorts first");
    assert.ok(queue.data.some((j) => j.status === "confirmed"), "confirmed job present");
    assert.ok(queue.data.some((j) => j.status === "completed"), "completed history present");

    const first = queue.data[0];
    assert.equal(first.service_name, "Switchboard & Wiring", "service name resolved");
    assert.equal(first.customer_name, "Aarav Deshmukh", "customer name resolved");
    assert.ok(first.slot_date && first.slot_time, "slot context present");
    assert.ok(first.address, "address present");
  });
});

/* ---------- pro profile management ---------- */

describe("pro profile management", () => {
  test("the pro can update bio, availability, phone and notes", async () => {
    const anonymous = await req("/providers/me/profile", { method: "PUT", body: { bio: "x" } });
    assert.equal(anonymous.status, 401, "profile updates require auth");
    const denied = await req("/providers/me/profile", { method: "PUT", token: customerToken, body: { bio: "x" } });
    assert.equal(denied.status, 404, "customers without a linked provider get 404");

    const updated = await req("/providers/me/profile", {
      method: "PUT",
      token: proToken,
      body: {
        bio: "Licensed electrician, now with 12 years of wiring experience.",
        locality: "Ambad",
        phone: "9876500001",
        experienceYears: 12,
        proNotes: "Gate code 123 at Vishwakarma Heights.",
        availability: ["Mon", "Fri"],
      },
    });
    assert.equal(updated.status, 200, "profile updated");
    const p = updated.data.profile;
    assert.equal(p.bio, "Licensed electrician, now with 12 years of wiring experience.");
    assert.equal(p.locality, "Ambad");
    assert.equal(p.phone, "9876500001");
    assert.equal(p.experience_years, 12);
    assert.equal(p.pro_notes, "Gate code 123 at Vishwakarma Heights.");
    assert.deepEqual(p.availability, ["Mon", "Fri"]);

    // Unknown weekday values are filtered out.
    const filtered = await req("/providers/me/profile", {
      method: "PUT",
      token: proToken,
      body: { availability: ["Mon", "Haxday"] },
    });
    assert.equal(filtered.status, 200, "availability update accepted");
    assert.deepEqual(filtered.data.profile.availability, ["Mon"], "invalid days dropped");

    // Non-positive experience is ignored, not clobbered.
    const badYears = await req("/providers/me/profile", {
      method: "PUT",
      token: proToken,
      body: { experienceYears: -5 },
    });
    assert.equal(badYears.data.profile.experience_years, 12, "invalid experience kept");

    // Partial updates leave the other fields untouched.
    const partial = await req("/providers/me/profile", {
      method: "PUT",
      token: proToken,
      body: { bio: "Only the bio changed." },
    });
    assert.equal(partial.status, 200, "partial update accepted");
    assert.equal(partial.data.profile.bio, "Only the bio changed.");
    assert.equal(partial.data.profile.locality, "Ambad", "locality untouched by partial update");

    // The persisted row reflects the edits.
    const stored = await queryFn(`SELECT bio, availability FROM providers WHERE name = 'Rahul Wagh'`);
    assert.equal(stored.rows[0].bio, "Only the bio changed.", "bio persisted");
    assert.deepEqual(stored.rows[0].availability, ["Mon"], "availability persisted");
  });
});
