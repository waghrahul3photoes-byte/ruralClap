import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import { api } from "../lib/api";
import type { AppNotification } from "../lib/types";
import { Button, EmptyState, Spinner } from "../components/ui";
import { NotificationRow } from "../components/NotificationRow";
import { useFetch } from "../lib/useFetch";

export default function Notifications() {
  const { data: items, loading, error, refetch } = useFetch<AppNotification[]>("/notifications");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const itemsList = items ?? [];
  // Optimistic read overlay — the server is the source of truth; this only
  // flips the current view until the next refetch.
  const [locallyRead, setLocallyRead] = useState<Set<number>>(new Set());

  const isRead = (n: AppNotification) => n.read || locallyRead.has(n.id);

  const open = async (n: AppNotification) => {
    if (!isRead(n)) {
      setLocallyRead((prev) => new Set(prev).add(n.id));
      api(`/notifications/${n.id}/read`, { method: "POST" }).catch(() => {});
    }
    // Booking-linked alerts jump straight to that booking's card on My Bookings.
    if (n.booking_id) navigate(`/bookings?focus=${n.booking_id}`);
    else if (n.link) navigate(n.link);
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await api("/notifications/read", { method: "POST" });
      setLocallyRead(new Set(itemsList.map((n) => n.id)));
      refetch();
    } catch {
      /* leave the read state untouched — the server is the source of truth */
    } finally {
      setBusy(false);
    }
  };

  const unread = itemsList.filter((n) => !isRead(n)).length;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-brand-950 sm:text-3xl">Notifications</h1>
          <p className="mt-2 text-sm text-slate-500">
            {unread > 0
              ? `${unread} unread update${unread === 1 ? "" : "s"} on your bookings and jobs.`
              : "You're all caught up."}
          </p>
        </div>
        {unread > 0 ? (
          <Button variant="outline" size="sm" onClick={markAll} disabled={busy}>
            Mark all as read
          </Button>
        ) : null}
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <EmptyState icon={<Bell className="h-10 w-10" />} title="Couldn't load notifications" desc={error} />
      ) : itemsList.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-10 w-10" />}
          title="No notifications yet"
          desc="Booking updates, job alerts and payment receipts will show up here."
        >
          <Link to="/services">
            <Button size="sm">Browse services</Button>
          </Link>
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-brand-900/10 bg-white shadow-sm">
          {itemsList.map((n, i) => (
            <NotificationRow key={n.id} n={n} onOpen={open} variant="full" read={isRead(n)} bordered={i > 0} />
          ))}
        </div>
      )}
    </div>
  );
}
