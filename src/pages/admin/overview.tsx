import { useEffect, useState } from "react";
import {
  BadgeCheck,
  Banknote,
  BarChart3,
  CalendarCheck,
  CreditCard,
  Download,
  PieChart,
  Receipt,
  RotateCcw,
  Star,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import type { AdminEarnings, AdminEarningsTotals, AdminProvider, AdminStats } from "../../lib/types";
import { getToken } from "../../lib/api";
import { formatINR } from "../../lib/utils";
import { Button, Input, Select } from "../../components/ui";
import { StatCard, TrendBars, monthLabel } from "../dashboard-shared";

/* ---------- overview: platform pulse ---------- */

export default function AdminOverview({
  stats,
  earnings,
  providers,
  onExport,
}: {
  stats: AdminStats;
  earnings: AdminEarnings | null;
  providers: AdminProvider[];
  onExport?: (filters: { from?: string; to?: string; providerId?: string }) => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [providerId, setProviderId] = useState("");
  const [totals, setTotals] = useState<AdminEarningsTotals | null>(null);
  const [totalsLoading, setTotalsLoading] = useState(false);

  // Debounced fetch of the filtered totals (same filters as the CSV export).
  useEffect(() => {
    const qs = new URLSearchParams();
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    if (providerId) qs.set("providerId", providerId);
    const q = qs.toString();
    let cancelled = false;
    const t = setTimeout(async () => {
      setTotalsLoading(true);
      try {
        const res = await fetch(`/api/admin/earnings/totals${q ? `?${q}` : ""}`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        if (!res.ok) throw new Error("totals");
        const data = (await res.json()) as AdminEarningsTotals;
        if (!cancelled) setTotals(data);
      } catch {
        // keep previous totals on failure
      } finally {
        if (!cancelled) setTotalsLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [from, to, providerId]);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard
          icon={<Wallet className="h-5 w-5" />}
          label="Gross revenue"
          value={formatINR(stats.revenue)}
          tint="bg-emerald-100 text-emerald-700"
        />
        <StatCard
          icon={<CalendarCheck className="h-5 w-5" />}
          label="Bookings"
          value={String(stats.bookings)}
          tint="bg-sky-100 text-sky-700"
        />
        <StatCard
          icon={<Users className="h-5 w-5" />}
          label="Users"
          value={String(stats.users)}
          tint="bg-brand-100 text-brand-800"
        />
        <StatCard
          icon={<Wrench className="h-5 w-5" />}
          label="Pros"
          value={String(stats.providers)}
          tint="bg-amber-100 text-amber-700"
        />
        <StatCard
          icon={<BadgeCheck className="h-5 w-5" />}
          label="Pending apps"
          value={String(stats.pending_providers)}
          tint="bg-rose-100 text-rose-700"
        />
        <StatCard
          icon={<Star className="h-5 w-5" />}
          label="Avg. rating"
          value={`${stats.avg_rating}★`}
          tint="bg-violet-100 text-violet-700"
        />
      </div>

      {earnings ? (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
              <TrendingUp className="h-5 w-5 text-brand-700" /> Platform earnings
            </h2>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">From</span>
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
              </div>
              <div>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">To</span>
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
              </div>
              <div>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  Professional
                </span>
                <Select value={providerId} onChange={(e) => setProviderId(e.target.value)} className="w-48">
                  <option value="">All professionals</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>
              <Button variant="outline" size="sm" onClick={() => onExport?.({ from, to, providerId })}>
                <Download className="h-4 w-4" /> Export CSV
              </Button>
            </div>
          </div>
          <div
            className={`mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-opacity ${
              totalsLoading ? "opacity-60" : ""
            }`}
          >
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Filtered totals</span>
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
              <Wallet className="h-4 w-4 text-emerald-600" />
              {totals ? formatINR(totals.gross) : "—"}
              <span className="font-medium text-slate-400">gross</span>
            </span>
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
              <Receipt className="h-4 w-4 text-rose-600" />
              {totals ? formatINR(totals.fees) : "—"}
              <span className="font-medium text-slate-400">fees</span>
            </span>
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
              <Banknote className="h-4 w-4 text-amber-600" />
              {totals ? formatINR(totals.payouts) : "—"}
              <span className="font-medium text-slate-400">pro payouts</span>
            </span>
            <span className="ml-auto text-xs font-semibold text-slate-500">
              {totals ? `${totals.count} booking${totals.count === 1 ? "" : "s"}` : ""}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard
              icon={<Wallet className="h-5 w-5" />}
              label="Platform earnings (commission)"
              value={formatINR(earnings.overview.platform_earnings)}
              tint="bg-emerald-100 text-emerald-700"
            />
            <StatCard
              icon={<Receipt className="h-5 w-5" />}
              label="Gross revenue (completed)"
              value={formatINR(earnings.overview.gross_revenue)}
              tint="bg-sky-100 text-sky-700"
            />
            <StatCard
              icon={<Banknote className="h-5 w-5" />}
              label="Pro payouts due"
              value={formatINR(earnings.overview.pro_payouts)}
              tint="bg-amber-100 text-amber-700"
            />
            <StatCard
              icon={<CreditCard className="h-5 w-5" />}
              label="Collected online"
              value={formatINR(earnings.overview.online_collected)}
              tint="bg-violet-100 text-violet-700"
            />
            <StatCard
              icon={<RotateCcw className="h-5 w-5" />}
              label="Refunds"
              value={formatINR(earnings.overview.refunded_amount)}
              hint={`${earnings.overview.refunded_bookings} booking${earnings.overview.refunded_bookings === 1 ? "" : "s"} refunded`}
              tint="bg-slate-100 text-slate-700"
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {/* Category breakdown */}
            <div className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
                <PieChart className="h-4 w-4 text-brand-600" /> Revenue by category
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="pb-2">Category</th>
                      <th className="pb-2 text-right">Jobs</th>
                      <th className="pb-2 text-right">Gross</th>
                      <th className="pb-2 text-right">Platform fee</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-900/5">
                    {earnings.byCategory.map((c) => (
                      <tr key={c.category}>
                        <td className="py-2 font-semibold text-brand-950">{c.category}</td>
                        <td className="py-2 text-right text-slate-500">{c.bookings}</td>
                        <td className="py-2 text-right font-semibold text-brand-800">{formatINR(c.gross)}</td>
                        <td className="py-2 text-right text-emerald-700">{formatINR(c.fees)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Monthly trend */}
            <div className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
                <BarChart3 className="h-4 w-4 text-brand-600" /> Monthly revenue trend
              </h3>
              <TrendBars
                items={earnings.byMonth.map((m) => ({
                  label: monthLabel(m.month),
                  value: m.gross,
                  sub: m.fees > 0 ? ` · ${formatINR(m.fees)} fee` : undefined,
                }))}
              />
            </div>
          </div>

          {/* Top professionals */}
          {earnings.topPros.length > 0 ? (
            <div className="mt-4 rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
                <Trophy className="h-4 w-4 text-amber-500" /> Top professionals by earnings
              </h3>
              <div className="mt-3 divide-y divide-brand-900/5">
                {earnings.topPros.map((p, i) => (
                  <div key={p.name} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-extrabold text-brand-700">
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-brand-950">{p.name}</p>
                        <p className="text-xs text-slate-400">
                          {p.locality ?? "Nashik"} · {p.jobs} jobs
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold text-brand-800">{formatINR(p.gross)}</p>
                      <p className="text-[11px] text-emerald-600">{formatINR(p.fees)} platform fee</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
