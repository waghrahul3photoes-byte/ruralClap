import { Bell, CalendarCheck, ChevronRight, IndianRupee } from "lucide-react";
import type { ProNotification } from "../../lib/types";
import { timeAgo } from "../../lib/utils";
import { EmptyState } from "../../components/ui";

const TYPE_META = {
  job: { icon: CalendarCheck, tone: "bg-brand-100 text-brand-700" },
  earnings: { icon: IndianRupee, tone: "bg-emerald-100 text-emerald-700" },
  info: { icon: Bell, tone: "bg-amber-100 text-amber-700" },
} as const;

export default function ProNotifications({
  notifications,
  onOpen,
}: {
  notifications: ProNotification[];
  /** Tap an alert to jump to its job card. */
  onOpen: (n: ProNotification) => void;
}) {
  return (
    <div className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
      <h3 className="text-sm font-extrabold text-brand-950">Job alerts</h3>
      <p className="mt-1 text-xs text-slate-500">
        New bookings, status updates and completed jobs land here — and as SMS/WhatsApp when a messaging key is
        configured.
      </p>
      {notifications.length === 0 ? (
        <div className="mt-2">
          <EmptyState
            icon={<Bell className="h-8 w-8" />}
            title="No alerts yet"
            desc="New job bookings and status updates will appear here."
          />
        </div>
      ) : (
        <div className="mt-4 space-y-1">
          {notifications.map((n) => {
            const meta = TYPE_META[n.type] ?? TYPE_META.info;
            const Icon = meta.icon;
            const isNew = !n.read;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => onOpen(n)}
                className={`group flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-brand-50/60 ${
                  isNew ? "bg-amber-50/40" : ""
                }`}
              >
                <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{n.title}</span>
                    {isNew ? (
                      <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        NEW
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">{n.body}</span>
                  <span className="mt-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    {timeAgo(n.time)}
                  </span>
                </span>
                <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand-600 opacity-0 transition-opacity group-hover:opacity-100">
                  View job
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
