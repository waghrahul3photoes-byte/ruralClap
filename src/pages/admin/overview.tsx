import {
  BadgeCheck,
  Banknote,
  BarChart3,
  CalendarCheck,
  CreditCard,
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
import type { AdminEarnings, AdminStats } from "../../lib/types";
import { formatINR } from "../../lib/utils";
import { StatCard, monthLabel } from "../dashboard-shared";

/* ---------- overview: platform pulse ---------- */

export default function AdminOverview({ stats, earnings }: { stats: AdminStats; earnings: AdminEarnings | null }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard icon={<Wallet className="h-5 w-5" />} label="Gross revenue" value={formatINR(stats.revenue)} tint="bg-emerald-100 text-emerald-700" />
        <StatCard icon={<CalendarCheck className="h-5 w-5" />} label="Bookings" value={String(stats.bookings)} tint="bg-sky-100 text-sky-700" />
        <StatCard icon={<Users className="h-5 w-5" />} label="Users" value={String(stats.users)} tint="bg-brand-100 text-brand-800" />
        <StatCard icon={<Wrench className="h-5 w-5" />} label="Pros" value={String(stats.providers)} tint="bg-amber-100 text-amber-700" />
        <StatCard icon={<BadgeCheck className="h-5 w-5" />} label="Pending apps" value={String(stats.pending_providers)} tint="bg-rose-100 text-rose-700" />
        <StatCard icon={<Star className="h-5 w-5" />} label="Avg. rating" value={`${stats.avg_rating}★`} tint="bg-violet-100 text-violet-700" />
      </div>

      {earnings ? (
        <div>
          <h2 className="mb-4 flex items-center gap-2 text-lg font-extrabold text-brand-950">
            <TrendingUp className="h-5 w-5 text-brand-700" /> Platform earnings
          </h2>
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
              <div className="mt-4 space-y-3">
                {(() => {
                  const max = Math.max(...earnings.byMonth.map((m) => m.gross), 1);
                  return earnings.byMonth.map((m) => (
                    <div key={m.month}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-600">{monthLabel(m.month)}</span>
                        <span className="text-slate-500">
                          {formatINR(m.gross)}
                          {m.fees > 0 ? (
                            <span className="text-emerald-600"> · {formatINR(m.fees)} fee</span>
                          ) : null}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-brand-900/8">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700"
                          style={{ width: `${Math.max((m.gross / max) * 100, m.gross > 0 ? 4 : 0)}%` }}
                        />
                      </div>
                    </div>
                  ));
                })()}
              </div>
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
                        <p className="text-xs text-slate-400">{p.locality ?? "Nashik"} · {p.jobs} jobs</p>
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
