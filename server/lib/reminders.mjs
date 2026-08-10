// Slot-reminder engine — the ~24h-before-slot no-show reducer.
//
// runReminderSweep(now) finds confirmed bookings whose slot falls inside each
// reminder offset's window, claims them atomically (reminders_sent) and fires
// the slot-reminder notification through the existing Knock pipeline. It is
// deliberately pure (injectable `now`) so tests are deterministic, and
// idempotent: a booking is reminded at most once per offset no matter how
// often the sweep runs — even two sweeps racing in the same process.
//
// Range scan: slots are stored as zero-padded "YYYY-MM-DD" + "HH:MM" strings,
// so the window check is a plain lexicographic BETWEEN over the concatenated
// form — provably correct, no timezone arithmetic, and identical to the
// wall-clock strings the rest of the app writes.
//
// Claim: `UPDATE ... SET reminders_sent = reminders_sent || $1::text[]
// WHERE NOT ($1 = ANY(reminders_sent))`. Under READ COMMITTED a racing sweep's
// WHERE is re-evaluated on the freshly-updated row and loses, so exactly one
// sweep sends each reminder. (Fire-and-forget notify: a slow messaging
// provider must never block the sweep.)
import { query } from "../db.mjs";
import { notifyCustomer } from "./notify.mjs";
import { REMINDER_OFFSETS, REMINDER_SWEEP_INTERVAL_MS } from "../constants.mjs";

const pad = (n) => String(n).padStart(2, "0");
const slotKey = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Run one sweep pass. Returns { sent, skipped } where `sent` counts bookings
 * claimed for a reminder and `skipped` counts claims lost to a concurrent
 * sweep (normally zero — it exists to prove the atomic guard works).
 */
export async function runReminderSweep(now = new Date()) {
  let sent = 0;
  let skipped = 0;
  for (const offset of REMINDER_OFFSETS) {
    const start = slotKey(new Date(now.getTime() + offset.windowMs - offset.toleranceMs));
    const end = slotKey(new Date(now.getTime() + offset.windowMs + offset.toleranceMs));
    const { rows } = await query(
      `SELECT b.id FROM bookings b
       WHERE b.status = 'confirmed'
         AND (b.slot_date::text || ' ' || b.slot_time) BETWEEN $1 AND $2
         AND NOT ($3 = ANY(b.reminders_sent))`,
      [start, end, offset.key]
    );
    for (const { id } of rows) {
      const claim = await query(
        `UPDATE bookings SET reminders_sent = reminders_sent || ARRAY[$1]
         WHERE id = $2 AND NOT ($1 = ANY(reminders_sent)) RETURNING id`,
        [offset.key, id]
      );
      if (claim.rowCount === 0) {
        skipped++;
        continue;
      }
      sent++;
      // The offset key rides in the payload so SMS templates / in-app copy
      // can tailor urgency (e.g. "tomorrow" vs "in about 2 hours").
      notifyCustomer("slot-reminder", id, { reminder: offset.key }).catch(() => {});
    }
  }
  return { sent, skipped };
}

/**
 * Background loop for the real server (main() in index.mjs — never in tests,
 * which import createApp()). The `running` flag prevents sweeps from stacking
 * if one ever runs longer than the interval; unref() means the timer never
 * holds the process open on its own.
 */
export function startReminderLoop(intervalMs = REMINDER_SWEEP_INTERVAL_MS) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const summary = await runReminderSweep();
      if (summary.sent > 0 || summary.skipped > 0) {
        console.info(`[reminders] sweep sent ${summary.sent}, skipped ${summary.skipped}`);
      }
    } catch (e) {
      console.warn("[reminders] sweep failed:", e.message);
    } finally {
      running = false;
    }
  };
  tick(); // catch anything due since the last restart
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return timer;
}
