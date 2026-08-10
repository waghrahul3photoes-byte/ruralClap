// In-app notification centre. The notifications table is written by
// server/lib/notify.mjs on every booking lifecycle event (booking-confirmed,
// new-job-assigned, job-started, job-completed, payment-receipt) — both when a
// message provider is configured and in the no-key dev fallback. These routes
// surface those rows as a per-user feed with unread tracking; every query is
// scoped to req.user.id so one customer can never read another's notifications.
import { query } from "../db.mjs";
import { authRequired } from "../auth.mjs";
import { createRouter } from "./wrap.mjs";

const api = createRouter();

/** Latest feed for the signed-in user, newest first. */
api.get("/notifications", authRequired, async (req, res) => {
  const { rows } = await query(
    `SELECT id, booking_id, event, channel, status, recipient, title, body, link, read, created_at
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT 60`,
    [req.user.id]
  );
  res.json(rows);
});

/** Number of unread notifications (polled by the navbar bell). */
api.get("/notifications/unread-count", authRequired, async (_req, res) => {
  const { rows } = await query(
    `SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND read = FALSE`,
    [_req.user.id]
  );
  res.json({ count: rows[0].count });
});

/** Mark every notification of the signed-in user as read. */
api.post("/notifications/read", authRequired, async (req, res) => {
  await query(`UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE`, [req.user.id]);
  res.json({ ok: true });
});

/** Mark a single notification as read (ownership enforced). */
api.post("/notifications/:id/read", authRequired, async (req, res) => {
  const up = await query(
    `UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2 RETURNING id`,
    [req.params.id, req.user.id]
  );
  if (up.rowCount === 0) return res.status(404).json({ error: "Notification not found" });
  res.json({ ok: true });
});

export default api;
