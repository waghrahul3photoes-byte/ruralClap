import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BOOKING_STATUSES, PAYOUT_STATUSES } from "../lib/constants";
import { formatINR } from "../lib/utils";
import { Badge } from "../components/ui";

/* ---------- shared dashboard bits (used by pro + admin panels) ---------- */

export function StatCard({
  icon,
  label,
  value,
  tint = "bg-brand-800 text-amber-300",
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  tint?: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft">
      <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tint}`}>{icon}</span>
      <p className="mt-3 text-xl font-extrabold text-brand-950 sm:text-2xl">{value}</p>
      <p className="mt-0.5 text-xs font-medium text-slate-500">{label}</p>
      {hint ? <p className="mt-0.5 text-[11px] font-semibold text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  desc,
  badge,
}: {
  eyebrow: string;
  title: string;
  desc: string;
  badge?: string;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-600">{eyebrow}</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-brand-950 sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-slate-600">{desc}</p>
      </div>
      {badge ? <Badge className="border border-amber-200 bg-amber-100 text-amber-800">{badge}</Badge> : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const st = BOOKING_STATUSES[status] || BOOKING_STATUSES.confirmed;
  return <Badge className={st.className}>{st.label}</Badge>;
}

export function ProPayoutBadge({ status }: { status: string }) {
  const st = PAYOUT_STATUSES[status] || PAYOUT_STATUSES.requested;
  return <Badge className={st.className}>{st.label}</Badge>;
}

export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${new Date(y!, m! - 1, 1).toLocaleDateString("en-IN", { month: "short" })} '${String(y).slice(2)}`;
}

/* ---------- monthly trend bars (pro earnings + admin revenue) ---------- */

export function TrendBars({
  items,
  gradient = "from-brand-500 to-brand-700",
}: {
  items: { label: string; value: number; sub?: string }[];
  gradient?: string;
}) {
  if (items.length === 0) return null;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="mt-5 space-y-3">
      {items.map((i) => (
        <div key={i.label}>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-600">{i.label}</span>
            <span className="text-slate-500">
              {formatINR(i.value)}
              {i.sub ? <span className="text-slate-400">{i.sub}</span> : null}
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-brand-900/8">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${gradient}`}
              style={{ width: `${Math.max((i.value / max) * 100, i.value > 0 ? 4 : 0)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- pagination (admin + any long table) ---------- */

/**
 * Client-side paging for a list of known length. Resets to page 1 whenever
 * the total changes (e.g. a filter or search narrows the list).
 */
export function usePaged(total: number, pageSize: number) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safe = Math.min(page, pageCount);
  useEffect(() => setPage(1), [total]);
  const go = (p: number) => setPage(Math.max(1, Math.min(p, pageCount)));
  const slice = <T,>(list: T[]) => list.slice((safe - 1) * pageSize, safe * pageSize);
  return { page: safe, pageCount, go, slice };
}

function pageWindow(page: number, pageCount: number): (number | "…")[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages: (number | "…")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(pageCount - 1, page + 1);
  if (start > 2) pages.push("…");
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < pageCount - 1) pages.push("…");
  pages.push(pageCount);
  return pages;
}

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  onPage: (p: number) => void;
}) {
  if (pageCount <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const btn =
    "inline-flex h-8 items-center gap-1 rounded-lg border border-brand-900/10 bg-white px-2.5 text-xs font-bold text-slate-600 transition-colors hover:bg-brand-50 hover:text-brand-900 disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-900/5 px-4 py-3">
      <p className="text-xs text-slate-500">
        Showing{" "}
        <span className="font-bold text-slate-700">
          {from}–{to}
        </span>{" "}
        of {total}
      </p>
      <div className="flex items-center gap-1">
        <button className={btn} onClick={() => onPage(page - 1)} disabled={page <= 1}>
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>
        {pageWindow(page, pageCount).map((p, i) =>
          p === "…" ? (
            <span key={`e${i}`} className="px-1 text-xs font-bold text-slate-400">
              …
            </span>
          ) : (
            <button
              key={p}
              onClick={() => onPage(p)}
              aria-current={p === page ? "page" : undefined}
              className={`h-8 w-8 rounded-lg text-xs font-bold transition-all ${
                p === page
                  ? "bg-brand-800 text-white shadow-soft"
                  : "border border-brand-900/10 bg-white text-slate-600 hover:bg-brand-50 hover:text-brand-900"
              }`}
            >
              {p}
            </button>
          )
        )}
        <button className={btn} onClick={() => onPage(page + 1)} disabled={page >= pageCount}>
          Next <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
