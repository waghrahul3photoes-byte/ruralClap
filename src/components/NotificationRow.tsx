import { NOTIFICATION_FALLBACK, NOTIFICATION_ICONS } from "../lib/constants";
import { timeAgo } from "../lib/utils";
import type { AppNotification } from "../lib/types";

/**
 * One customer notification row — shared by the navbar bell dropdown
 * (compact) and the full notification centre page (full), so the read-state
 * dots, icons and timestamps never drift apart.
 */
export function NotificationRow({
  n,
  onOpen,
  variant = "full",
  read,
  bordered = false,
}: {
  n: AppNotification;
  onOpen: (n: AppNotification) => void;
  variant?: "compact" | "full";
  /** Read-state override (e.g. optimistic local marking) — defaults to n.read. */
  read?: boolean;
  /** Draw a top border between stacked rows (full variant on the feed page). */
  bordered?: boolean;
}) {
  const meta = NOTIFICATION_ICONS[n.event] ?? NOTIFICATION_FALLBACK;
  const Icon = meta.icon;
  const isRead = read ?? n.read;

  if (variant === "compact") {
    return (
      <button
        onClick={() => onOpen(n)}
        className="flex w-full items-start gap-3 border-b border-slate-50 px-4 py-3 text-left transition-colors hover:bg-brand-50/60"
      >
        <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${meta.tone}`}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-slate-900">{n.title || n.event}</span>
            {!isRead ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" /> : null}
          </span>
          {n.body ? <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500">{n.body}</span> : null}
          <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {timeAgo(n.created_at)}
          </span>
        </span>
      </button>
    );
  }

  return (
    <button
      onClick={() => onOpen(n)}
      className={`flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-brand-50/60 ${
        bordered ? "border-t border-brand-900/5" : ""
      } ${isRead ? "" : "bg-amber-50/40"}`}
    >
      <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${meta.tone}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-900">{n.title || n.event}</span>
          {!isRead ? (
            <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">NEW</span>
          ) : null}
        </span>
        {n.body ? <span className="mt-1 block text-sm text-slate-600">{n.body}</span> : null}
        <span className="mt-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">
          {timeAgo(n.created_at)}
        </span>
      </span>
      <span className="mt-1 hidden text-xs font-semibold text-brand-700 sm:block">Open →</span>
    </button>
  );
}
