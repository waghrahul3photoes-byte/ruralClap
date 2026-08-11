// ruralClap — slot-reminder sweep (node:test).
//
// The no-show reducer: an idempotent sweep that finds confirmed bookings whose
// slot falls in a reminder window (24h and 2h before), claims them atomically
// (reminders_sent) and fires the slot-reminder notification through the
// existing Knock pipeline. `now` is injectable so every test is deterministic;
// the seeded live bookings are cleared first so the sweep only ever sees this
// file's own rows. Each file boots its own throwaway Postgres DB via helpers.mjs.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, localDate, localTime, teardownTest } from "./helpers.mjs";

let server;
let dbName;
let req;
let queryFn;
let customerId = 0;
let svcId = 0;
let proId = 0;
let reminders; // { runReminderSweep } — imported AFTER bootstrap so the db pool binds to the test DB

const HOUR = 3600 * 1000;

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
  queryFn = ctx.query;
  customerId = ctx.customerId;
  svcId = ctx.svcId;
  proId = ctx.proId;
  reminders = await import("../lib/reminders.mjs");
  // The seed leaves live (confirmed/in_progress) bookings that could land in
  // the sweep window — clear them so this file owns every reminder.
  await queryFn(`DELETE FROM bookings WHERE status IN ('confirmed', 'in_progress')`);
});

after(async () => {
  await teardownTest({ server, dbName });
});

// Distinct slot times per insert keep the atomic per-pro slot guard out of the
// picture entirely (all rows use the same demo pro).
let seq = 0;
async function insertBooking(slotMs, status = "confirmed") {
  seq += 1;
  const d = new Date(slotMs);
  const { rows } = await queryFn(
    `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price, payment_status, payment_method)
     VALUES ($1,$2,$3,$4,$5,$6,'Ambad','Reminder test address',$7,500,'pending','cod') RETURNING id`,
    [`RC-REM-${String(seq).padStart(4, "0")}`, customerId, svcId, proId, localDate(d), localTime(d), status]
  );
  return rows[0].id;
}

// Notifications are fire-and-forget — poll until the audit table settles.
async function waitForReminderCount(n) {
  for (let i = 0; i < 30; i++) {
    const { rows } = await queryFn(`SELECT count(*)::int AS n FROM notifications WHERE event = 'slot-reminder'`);
    if (rows[0].n >= n) return rows[0].n;
    await new Promise((r) => setTimeout(r, 200));
  }
  const { rows } = await queryFn(`SELECT count(*)::int AS n FROM notifications WHERE event = 'slot-reminder'`);
  return rows[0].n;
}

async function waitForBookingReminderCount(id, n) {
  for (let i = 0; i < 30; i++) {
    const { rows } = await queryFn(
      `SELECT count(*)::int AS n FROM notifications WHERE booking_id = $1 AND event = 'slot-reminder'`,
      [id]
    );
    if (rows[0].n >= n) return rows[0].n;
    await new Promise((r) => setTimeout(r, 200));
  }
  const { rows } = await queryFn(
    `SELECT count(*)::int AS n FROM notifications WHERE booking_id = $1 AND event = 'slot-reminder'`,
    [id]
  );
  return rows[0].n;
}

describe("slot-reminder sweep", () => {
  test("reminds a booking once, exactly once", async () => {
    const now = new Date();
    const id = await insertBooking(now.getTime() + 24 * HOUR);

    const first = await reminders.runReminderSweep(now);
    assert.deepEqual(first, { sent: 1, skipped: 0 }, "one booking claimed");

    assert.equal(await waitForReminderCount(1), 1, "slot-reminder audited");
    const audit = await queryFn(
      `SELECT event, status, recipient FROM notifications WHERE booking_id = $1 AND event = 'slot-reminder'`,
      [id]
    );
    assert.ok(audit.rows[0].recipient, "customer recipient recorded");
    assert.equal(audit.rows[0].status, "skipped", "no KNOCK_API_KEY in tests → skipped");

    const stored = await queryFn(`SELECT reminders_sent FROM bookings WHERE id = $1`, [id]);
    assert.deepEqual(stored.rows[0].reminders_sent, ["24h"], "offset recorded on the booking");

    // A later sweep within the window must not send again.
    const second = await reminders.runReminderSweep(new Date(now.getTime() + 10 * 60 * 1000));
    assert.deepEqual(second, { sent: 0, skipped: 0 }, "already-reminded booking filtered out");
    assert.equal(await waitForReminderCount(1), 1, "still exactly one reminder");
    const after = await queryFn(`SELECT reminders_sent FROM bookings WHERE id = $1`, [id]);
    assert.deepEqual(after.rows[0].reminders_sent, ["24h"], "dedupe key unchanged");
  });

  test("reminds every in-window confirmed booking and ignores the rest", async () => {
    const now = new Date();
    const lowerEdge = await insertBooking(now.getTime() + 22 * HOUR); // tolerance lower bound (inclusive)
    const upperEdge = await insertBooking(now.getTime() + 26 * HOUR); // tolerance upper bound (inclusive)
    const tooSoon = await insertBooking(now.getTime() + 21 * HOUR);
    const tooLate = await insertBooking(now.getTime() + 28 * HOUR);
    const inProgress = await insertBooking(now.getTime() + 24 * HOUR + 3 * 60 * 1000, "in_progress");
    const cancelled = await insertBooking(now.getTime() + 24 * HOUR + 5 * 60 * 1000, "cancelled");

    const summary = await reminders.runReminderSweep(now);
    assert.equal(summary.sent, 2, "both in-window confirmed bookings reminded");
    assert.equal(summary.skipped, 0);

    assert.equal(await waitForReminderCount(3), 3, "2 new + 1 from the previous test");
    const notified = (
      await queryFn(`SELECT booking_id FROM notifications WHERE event = 'slot-reminder'`)
    ).rows.map((r) => r.booking_id);
    assert.ok(notified.includes(lowerEdge) && notified.includes(upperEdge), "window bookings notified");

    for (const id of [tooSoon, tooLate, inProgress, cancelled]) {
      const stored = await queryFn(`SELECT reminders_sent FROM bookings WHERE id = $1`, [id]);
      assert.deepEqual(stored.rows[0].reminders_sent, [], `booking ${id} untouched`);
    }
  });

  test("fires the 2h reminder independently of the 24h one", async () => {
    const now = new Date();
    // +5 min keeps these slots off the minute boundaries used by earlier
    // tests (the live-slot unique index is per provider+date+time).
    const soon = await insertBooking(now.getTime() + 2 * HOUR + 5 * 60 * 1000);
    const day = await insertBooking(now.getTime() + 24 * HOUR + 5 * 60 * 1000);

    // At `now`: the 2h booking matches the '2h' offset, the 24h booking the
    // '24h' one — each claimed with its own key.
    const first = await reminders.runReminderSweep(now);
    assert.equal(first.sent, 2, "both offsets claim their booking");
    assert.equal(first.skipped, 0);

    const soonStored = await queryFn(`SELECT reminders_sent FROM bookings WHERE id = $1`, [soon]);
    assert.deepEqual(soonStored.rows[0].reminders_sent, ["2h"], "2h offset recorded for the soon booking");
    const dayStored1 = await queryFn(`SELECT reminders_sent FROM bookings WHERE id = $1`, [day]);
    assert.deepEqual(dayStored1.rows[0].reminders_sent, ["24h"], "only the 24h offset recorded so far");

    // 22h later the same booking is 2h from its slot → the '2h' reminder fires
    // on top of the earlier '24h' one — offsets are independent. (Other live
    // bookings from earlier tests in this file may also come due in the shared
    // DB, so the global count is checked per-booking below instead.)
    const second = await reminders.runReminderSweep(new Date(now.getTime() + 22 * HOUR));
    assert.ok(second.sent >= 1, "the day booking's 2h reminder fires");
    assert.equal(await waitForBookingReminderCount(day, 2), 2, "both reminders audited");
    const dayStored2 = await queryFn(`SELECT reminders_sent FROM bookings WHERE id = $1`, [day]);
    const sent = dayStored2.rows[0].reminders_sent;
    assert.ok(sent.includes("24h") && sent.includes("2h"), "both offsets recorded on the day booking");

    // Neither offset re-fires on a later sweep.
    const third = await reminders.runReminderSweep(new Date(now.getTime() + 22 * HOUR + 5 * 60 * 1000));
    assert.equal(third.sent, 0, "nothing re-sent for either offset");
    assert.equal(await waitForBookingReminderCount(day, 2), 2, "still exactly two reminders");
    const dayStored3 = await queryFn(`SELECT reminders_sent FROM bookings WHERE id = $1`, [day]);
    assert.equal(dayStored3.rows[0].reminders_sent.length, 2, "dedupe keys stable");
  });
});
