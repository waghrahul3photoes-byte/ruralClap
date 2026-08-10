// ruralClap — arrival-verification OTP tests (node:test).
//
// The trust/safety flow: when the pro starts a visit the server issues a
// single-use 6-digit code (hashed at rest, 10-min TTL) and SMSes it to the
// customer; the customer confirms arrival by entering it. Covers issuance on
// start, the happy path, wrong-code lockout, expiry + resend, auth/ownership/
// status guards and the no-leak rule (the code never appears in any API
// response or in the in-app copy). Each file boots its own throwaway Postgres
// DB via helpers.mjs.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, localDate, teardownTest } from "./helpers.mjs";

let server;
let dbName;
let req;
let queryFn;
let customerToken = "";
let proToken = "";
let svcId = 0;
let rahulId = 0;
let otp; // { issueForBooking } — imported AFTER bootstrap so the db pool binds to the test DB

// Day-after-tomorrow so the seeded demo slots never collide with these.
const later = localDate(new Date(Date.now() + 2 * 86400000));
// Each live booking gets a unique minute so the atomic per-pro slot guard
// never trips between tests in this file.
let slotMinute = 0;
const nextSlot = () => {
  slotMinute += 1;
  return `${String(10 + Math.floor(slotMinute / 60)).padStart(2, "0")}:${String(slotMinute % 60).padStart(2, "0")}`;
};

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
  queryFn = ctx.query;
  customerToken = ctx.customerToken;
  proToken = ctx.proToken;
  svcId = ctx.svcId;
  const rahul = await queryFn(`SELECT id FROM providers WHERE name = 'Rahul Wagh'`);
  rahulId = rahul.rows[0].id;
  otp = await import("../lib/otp.mjs");
});

after(async () => {
  await teardownTest({ server, dbName });
});

/** Book with the demo pro (Rahul covers Ambad) and start the visit. */
async function makeLiveBooking() {
  const created = await req("/bookings", {
    method: "POST",
    token: customerToken,
    body: {
      serviceId: svcId,
      providerId: rahulId,
      slotDate: later,
      slotTime: nextSlot(),
      locality: "Ambad",
      address: "12 Vishwakarma Heights, Ambad",
      paymentMethod: "cod",
    },
  });
  assert.equal(created.status, 201, "booking created for the arrival flow");
  const id = created.data.booking.id;
  const started = await req(`/providers/me/bookings/${id}/status`, {
    method: "POST",
    token: proToken,
    body: { status: "in_progress" },
  });
  assert.equal(started.status, 200, "pro starts the visit");
  return id;
}

const confirm = (id, code, token = customerToken) =>
  req(`/bookings/${id}/confirm-arrival`, { method: "POST", token, body: { code } });

const waitForEvent = async (bookingId, event) => {
  for (let i = 0; i < 30; i++) {
    const rows = await queryFn(
      `SELECT event, title, body, recipient FROM notifications WHERE booking_id = $1 AND event = $2`,
      [bookingId, event]
    );
    if (rows.rowCount > 0) return rows.rows[0];
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
};

describe("arrival OTP — issuance", () => {
  test("starting a visit stores a hashed code and no API response leaks it", async () => {
    const id = await makeLiveBooking();

    const stored = await queryFn(
      `SELECT arrival_otp_hash, arrival_otp_attempts, arrival_otp_expires_at FROM bookings WHERE id = $1`,
      [id]
    );
    const row = stored.rows[0];
    assert.ok(row.arrival_otp_hash, "hash stored on the booking");
    assert.equal(row.arrival_otp_attempts, 0, "attempt counter starts at zero");
    const ttlMin = (new Date(row.arrival_otp_expires_at).getTime() - Date.now()) / 60000;
    assert.ok(ttlMin > 8 && ttlMin <= 10, "expiry respects the 10-minute TTL");

    // OTP internals must never leave the API.
    const statusRes = await req(`/providers/me/bookings/${id}/status`, {
      method: "POST",
      token: proToken,
      body: { status: "in_progress" },
    });
    assert.equal(statusRes.status, 200);
    assert.ok(!("arrival_otp_hash" in statusRes.data.booking), "status response strips the hash");
    assert.ok(!("arrival_otp_attempts" in statusRes.data.booking), "status response strips attempts");
    assert.ok(!("code" in statusRes.data.booking) && !("otp" in statusRes.data.booking), "status response never contains a code");

    const mine = await req("/bookings", { token: customerToken });
    const myRow = mine.data.find((b) => b.id === id);
    assert.ok(myRow, "booking present in the customer list");
    assert.ok(!("arrival_otp_hash" in myRow), "customer list strips the hash");

    const queue = await req("/providers/me/bookings", { token: proToken });
    const queueRow = queue.data.find((b) => b.id === id);
    assert.ok(queueRow, "booking present in the pro job queue");
    assert.ok(!("arrival_otp_hash" in queueRow), "pro queue strips the hash");
  });
});

describe("arrival OTP — verification", () => {
  test("a correct code verifies once and persists the verified timestamp", async () => {
    const id = await makeLiveBooking();
    const code = await otp.issueForBooking(id);

    const ok = await confirm(id, code);
    assert.equal(ok.status, 200, "correct code confirms arrival");
    assert.deepEqual(ok.data, { ok: true });

    const after = await queryFn(`SELECT arrival_verified_at, arrival_otp_hash FROM bookings WHERE id = $1`, [id]);
    assert.ok(after.rows[0].arrival_verified_at, "verified timestamp persisted");
    assert.equal(after.rows[0].arrival_otp_hash, null, "code is single-use — hash cleared");

    const mine = await req("/bookings", { token: customerToken });
    assert.ok(mine.data.find((b) => b.id === id).arrival_verified_at, "verified timestamp visible to the client");

    const again = await confirm(id, code);
    assert.equal(again.status, 400, "reusing the code is refused");
    assert.match(again.data.error, /already verified/i);
  });

  test("five wrong attempts lock the booking out", async () => {
    const id = await makeLiveBooking();
    const code = await otp.issueForBooking(id);
    const wrong = code === "000000" ? "000001" : "000000";

    for (let i = 0; i < 5; i++) {
      const r = await confirm(id, wrong);
      assert.equal(r.status, 400, `wrong attempt ${i + 1} refused`);
    }
    const attempts = await queryFn(`SELECT arrival_otp_attempts FROM bookings WHERE id = $1`, [id]);
    assert.equal(attempts.rows[0].arrival_otp_attempts, 5, "attempt counter stops at the cap");

    const locked = await confirm(id, code);
    assert.equal(locked.status, 400, "correct code refused after lockout");
    assert.match(locked.data.error, /too many/i);
  });

  test("expired codes are refused and resend regenerates a fresh one", async () => {
    const id = await makeLiveBooking();
    const code1 = await otp.issueForBooking(id);
    const before = await queryFn(`SELECT arrival_otp_hash FROM bookings WHERE id = $1`, [id]);
    const hashBefore = before.rows[0].arrival_otp_hash;

    // Expire the code, then prove it's dead.
    await queryFn(`UPDATE bookings SET arrival_otp_expires_at = now() - interval '1 minute' WHERE id = $1`, [id]);
    const expired = await confirm(id, code1);
    assert.equal(expired.status, 400, "expired code refused");
    assert.match(expired.data.error, /expired/i);

    // Resend regenerates: new hash, refreshed expiry, resend counter bumped.
    const resend = await req(`/bookings/${id}/arrival-otp`, { method: "POST", token: customerToken });
    assert.equal(resend.status, 200, "resend issues a fresh code");
    assert.deepEqual(resend.data, { ok: true });
    const after = await queryFn(
      `SELECT arrival_otp_hash, arrival_otp_expires_at, arrival_otp_resends FROM bookings WHERE id = $1`,
      [id]
    );
    assert.notEqual(after.rows[0].arrival_otp_hash, hashBefore, "hash regenerated");
    assert.ok(new Date(after.rows[0].arrival_otp_expires_at).getTime() > Date.now(), "expiry refreshed");
    assert.equal(after.rows[0].arrival_otp_resends, 1, "resend counted");

    // The old code is dead; a freshly issued code still verifies end to end.
    const oldDead = await confirm(id, code1);
    assert.equal(oldDead.status, 400, "old code invalidated by resend");
    const code2 = await otp.issueForBooking(id);
    const fresh = await confirm(id, code2);
    assert.equal(fresh.status, 200, "fresh code verifies after a resend");
  });
});

describe("arrival OTP — guards", () => {
  test("auth, ownership, status and format guards", async () => {
    const id = await makeLiveBooking();

    // Anonymous.
    assert.equal((await confirm(id, "123456", "")).status, 401, "anonymous confirm refused");
    const anonResend = await req(`/bookings/${id}/arrival-otp`, { method: "POST" });
    assert.equal(anonResend.status, 401, "anonymous resend refused");

    // Another customer can't confirm someone else's booking.
    const other = await req("/auth/register", {
      method: "POST",
      body: { name: "Second Customer", email: "second@ruralclap.in", password: "password123" },
    });
    assert.equal(other.status, 201, "second customer registered");
    const stolen = await confirm(id, "123456", other.data.token);
    assert.equal(stolen.status, 404, "non-owner confirm is a 404");
    const stolenResend = await req(`/bookings/${id}/arrival-otp`, { method: "POST", token: other.data.token });
    assert.equal(stolenResend.status, 404, "non-owner resend is a 404");

    // Malformed code.
    const malformed = await confirm(id, "12ab");
    assert.equal(malformed.status, 400, "non-6-digit code refused");

    // Confirmed (not started) bookings have no code yet.
    const plain = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: {
        serviceId: svcId,
        providerId: rahulId,
        slotDate: later,
        slotTime: nextSlot(),
        locality: "Ambad",
        address: "Flat 1, Test Street, Ambad",
        paymentMethod: "cod",
      },
    });
    const plainId = plain.data.booking.id;
    assert.equal((await confirm(plainId, "123456")).status, 400, "confirm before start refused");
    const earlyResend = await req(`/bookings/${plainId}/arrival-otp`, { method: "POST", token: customerToken });
    assert.equal(earlyResend.status, 400, "resend before start refused");

    // Completed bookings can't be verified after the fact.
    const done = await req(`/providers/me/bookings/${id}/status`, {
      method: "POST",
      token: proToken,
      body: { status: "completed" },
    });
    assert.equal(done.status, 200, "pro completes the visit");
    const late = await confirm(id, "123456");
    assert.equal(late.status, 400, "confirm after completion refused");
  });

  test("the arrival-otp audit row never embeds the code", async () => {
    const id = await makeLiveBooking();
    const row = await waitForEvent(id, "arrival-otp");
    assert.ok(row, "arrival-otp notification audited");
    assert.ok(row.recipient, "recipient recorded");
    const copy = `${row.title ?? ""} ${row.body ?? ""}`;
    assert.ok(!/\b\d{6}\b/.test(copy), "in-app copy contains no 6-digit code");
  });
});
