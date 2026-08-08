import { useState } from "react";
import { Banknote, BarChart3, IndianRupee, TrendingUp, Wallet } from "lucide-react";
import type { ProPayouts, ProStats } from "../../lib/types";
import { formatINR, timeAgo } from "../../lib/utils";
import { Button, Input } from "../../components/ui";
import { ProPayoutBadge, StatCard, monthLabel } from "../dashboard-shared";

/* ---------- pro earnings ---------- */

export default function ProEarnings({
  stats,
  payouts,
  busyId,
  onRequest,
}: {
  stats: ProStats;
  payouts: ProPayouts;
  busyId: number | null;
  onRequest: (amount: number) => void;
}) {
  const [amount, setAmount] = useState("");
  const parsed = Number(amount);
  const max = Math.max(...stats.byMonth.map((m) => m.earnings), 1);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={<Wallet className="h-5 w-5" />}
          label="Available balance"
          value={formatINR(stats.available_balance)}
          tint="bg-emerald-100 text-emerald-700"
        />
        <StatCard
          icon={<IndianRupee className="h-5 w-5" />}
          label="Lifetime earnings"
          value={formatINR(stats.earnings)}
          tint="bg-sky-100 text-sky-700"
        />
        <StatCard
          icon={<TrendingUp className="h-5 w-5" />}
          label="This month"
          value={formatINR(stats.this_month)}
          tint="bg-brand-100 text-brand-800"
        />
        <StatCard
          icon={<Banknote className="h-5 w-5" />}
          label="Withdrawn"
          value={formatINR(stats.withdrawn)}
          tint="bg-amber-100 text-amber-700"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Monthly trend */}
        <div className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
            <BarChart3 className="h-4 w-4 text-brand-600" /> Earnings trend
          </h3>
          {stats.byMonth.length === 0 ? (
            <p className="mt-6 text-sm text-slate-400">No completed jobs yet — earnings will appear here.</p>
          ) : (
            <div className="mt-5 space-y-3">
              {stats.byMonth.map((m) => (
                <div key={m.month}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600">{monthLabel(m.month)}</span>
                    <span className="text-slate-500">
                      {formatINR(m.earnings)}
                      {m.jobs > 0 ? <span className="text-slate-400"> · {m.jobs} jobs</span> : null}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-brand-900/8">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-brand-700"
                      style={{ width: `${Math.max((m.earnings / max) * 100, m.earnings > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 rounded-lg bg-brand-50 px-3 py-2 text-[11px] text-brand-800">
            Platform commission {stats.platform_fees > 0 ? `${formatINR(stats.platform_fees)} withheld` : "deducted per job"} —
            you keep the rest. Settlements run weekly.
          </p>
        </div>

        {/* Withdraw */}
        <div className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
            <Banknote className="h-4 w-4 text-brand-600" /> Withdraw earnings
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Transfer your available balance to your bank (NEFT) — processed within 24 hours.
          </p>
          <div className="mt-4 flex items-end gap-2">
            <div className="flex-1">
              <span className="mb-1.5 block text-sm font-semibold text-brand-900">Amount (₹)</span>
              <Input
                type="number"
                min={100}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 2000"
              />
            </div>
            <Button
              loading={busyId === -1}
              disabled={!Number.isFinite(parsed) || parsed < 100}
              onClick={() => onRequest(parsed)}
            >
              Request
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            Available: {formatINR(stats.available_balance)} · Min ₹100
            {payouts.pendingAmount > 0
              ? ` · ${formatINR(payouts.pendingAmount)} already pending`
              : ""}
          </p>

          {/* Payout history */}
          <div className="mt-6 border-t border-brand-900/5 pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-400">Withdrawal history</h4>
            {payouts.payouts.length === 0 ? (
              <p className="mt-2 text-sm text-slate-400">No withdrawals yet.</p>
            ) : (
              <div className="mt-2 divide-y divide-brand-900/5">
                {payouts.payouts.slice(0, 6).map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-sm font-bold text-brand-950">{formatINR(p.amount)}</p>
                      <p className="text-[11px] text-slate-400">{timeAgo(p.created_at)}</p>
                    </div>
                    <ProPayoutBadge status={p.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
