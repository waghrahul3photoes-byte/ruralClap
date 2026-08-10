import { useState } from "react";
import {
  Banknote,
  BarChart3,
  CalendarCheck,
  ChevronRight,
  CreditCard,
  Download,
  IndianRupee,
  MapPin,
  Percent,
  Phone,
  Receipt,
  Ticket,
  TrendingUp,
  UserRound,
  Wallet,
} from "lucide-react";
import type { ProEarningRow, ProPayouts, ProStats } from "../../lib/types";
import { formatINR, formatSlotDate, timeAgo } from "../../lib/utils";
import { downloadCsv } from "../../lib/download";
import { Badge, Button, Input, Modal } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { ProPayoutBadge, StatCard, TrendBars, monthLabel } from "../dashboard-shared";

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
  const { notify } = useToast();
  const [amount, setAmount] = useState("");
  const [detail, setDetail] = useState<ProEarningRow | null>(null);
  const parsed = Number(amount);

  const exportCsv = async () => {
    try {
      await downloadCsv("/providers/me/earnings/export.csv", "ruralclap-earnings.csv");
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const hasOverride = stats.profile.commission_percent != null;
  const rate = hasOverride ? Number(stats.profile.commission_percent) : 15;

  return (
    <>
      {/* Your commission rate */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <Percent className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-extrabold text-brand-950">Your platform commission</p>
            <p className="text-xs text-slate-500">
              {hasOverride
                ? "A fixed rate set for you — applied to every booking at booking time."
                : "Inherits the per-service default — it depends on the service booked."}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-2xl font-extrabold text-brand-800">{rate}%</p>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            {hasOverride ? "your rate" : "default rate"}
          </p>
          {hasOverride ? (
            <p className="text-[11px] font-bold text-emerald-600">you keep {100 - rate}% of each booking</p>
          ) : null}
        </div>
      </div>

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
            <TrendBars
              gradient="from-emerald-500 to-brand-700"
              items={stats.byMonth.map((m) => ({
                label: monthLabel(m.month),
                value: m.earnings,
                sub: m.jobs > 0 ? ` · ${m.jobs} jobs` : undefined,
              }))}
            />
          )}
          <p className="mt-4 rounded-lg bg-brand-50 px-3 py-2 text-[11px] text-brand-800">
            At {rate}% commission, the platform{" "}
            {stats.platform_fees > 0
              ? `withheld ${formatINR(stats.platform_fees)} from completed jobs`
              : "deducts per job"}{" "}
            — you keep the rest. Settlements run weekly.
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
            {payouts.pendingAmount > 0 ? ` · ${formatINR(payouts.pendingAmount)} already pending` : ""}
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

      {/* Per-booking breakdown — what the pro keeps on every completed job */}
      <div className="overflow-hidden rounded-2xl border border-brand-900/8 bg-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-900/5 px-5 py-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
              <Receipt className="h-4 w-4 text-brand-600" /> Booking history — what you kept
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Every completed job, with the platform commission frozen at booking time.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>
        {stats.job_history.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">
            No completed jobs yet — your keep amounts will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-brand-50/60 text-xs font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Job</th>
                  <th className="px-5 py-2.5 text-right">Gross</th>
                  <th className="px-5 py-2.5 text-right">Commission</th>
                  <th className="px-5 py-2.5 text-right">You keep</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-900/5">
                {stats.job_history.map((j) => {
                  const feePct = j.total_price > 0 ? Math.round((j.platform_fee / j.total_price) * 100) : 0;
                  return (
                    <tr
                      key={j.id}
                      onClick={() => setDetail(j)}
                      title="View booking details"
                      className="group cursor-pointer transition-colors hover:bg-brand-50/40"
                    >
                      <td className="px-5 py-3">
                        <p className="font-semibold text-brand-950">{j.service_name}</p>
                        <p className="text-[11px] text-slate-400">
                          {j.booking_code} · {formatSlotDate(j.slot_date)} · {j.slot_time}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-600">{formatINR(j.total_price)}</td>
                      <td className="px-5 py-3 text-right">
                        <span className="inline-flex items-center gap-1.5 text-rose-600">
                          −{formatINR(j.platform_fee)}
                          <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-500">
                            {feePct}%
                          </span>
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-extrabold text-emerald-600">
                        <span className="inline-flex items-center gap-1.5">
                          {formatINR(j.total_price - j.platform_fee)}
                          <ChevronRight className="h-4 w-4 text-slate-300 transition-colors group-hover:text-brand-600" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Booking details modal */}
      <Modal
        open={detail !== null}
        title={
          detail ? (
            <div>
              <h3 className="text-lg font-extrabold text-brand-950">{detail.service_name}</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {detail.booking_code} · {formatSlotDate(detail.slot_date)} · {detail.slot_time}
              </p>
            </div>
          ) : null
        }
        onClose={() => setDetail(null)}
        footer={
          <Button variant="ghost" onClick={() => setDetail(null)}>
            Close
          </Button>
        }
      >
        {detail ? (
          <>
            <div className="mt-4 space-y-2.5 text-sm text-slate-600">
              <p className="flex items-center gap-2.5">
                <UserRound className="h-4 w-4 shrink-0 text-brand-600" />
                <span className="font-semibold text-brand-950">{detail.customer_name ?? "Customer"}</span>
                {detail.customer_phone ? (
                  <a
                    href={`tel:${detail.customer_phone}`}
                    className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline"
                  >
                    <Phone className="h-3 w-3" /> {detail.customer_phone}
                  </a>
                ) : null}
              </p>
              <p className="flex items-center gap-2.5">
                <CalendarCheck className="h-4 w-4 shrink-0 text-brand-600" />
                {formatSlotDate(detail.slot_date)} at {detail.slot_time}
              </p>
              <p className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 shrink-0 text-brand-600" />
                <span className="truncate">
                  {detail.address}
                  {detail.locality ? `, ${detail.locality}` : ""}
                </span>
              </p>
              {detail.notes ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <span className="font-bold">Note:</span> {detail.notes}
                </p>
              ) : null}
              <p className="flex items-center gap-2.5">
                <CreditCard className="h-4 w-4 shrink-0 text-brand-600" />
                <span className="font-semibold capitalize">{detail.payment_method ?? "cod"}</span>
                {detail.payment_status === "paid" ? (
                  <Badge className="bg-emerald-100 text-emerald-700">Paid</Badge>
                ) : (
                  <Badge className="bg-slate-100 text-slate-600">{detail.payment_status ?? "pending"}</Badge>
                )}
              </p>
              {detail.promo_code ? (
                <p className="flex items-center gap-2.5 text-emerald-700">
                  <Ticket className="h-4 w-4 shrink-0" />
                  <span className="font-bold">Promo {detail.promo_code}</span>
                  {detail.discount_amount ? <span>· −{formatINR(detail.discount_amount)}</span> : null}
                </p>
              ) : null}
            </div>

            <div className="mt-5 rounded-2xl bg-brand-50/70 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-600">Gross</span>
                <span className="font-bold text-slate-800">{formatINR(detail.total_price)}</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-600">Platform commission</span>
                <span className="font-bold text-rose-600">−{formatINR(detail.platform_fee)}</span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-brand-900/10 pt-3">
                <span className="font-extrabold text-brand-950">You kept</span>
                <span className="text-lg font-extrabold text-emerald-600">
                  {formatINR(detail.total_price - detail.platform_fee)}
                </span>
              </div>
            </div>
          </>
        ) : null}
      </Modal>
    </>
  );
}
