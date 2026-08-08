import { useState } from "react";
import { CalendarCheck, CreditCard, RotateCcw } from "lucide-react";
import type { AdminBooking } from "../../lib/types";
import { formatINR, formatSlotDate } from "../../lib/utils";
import { BOOKING_STATUSES } from "../../lib/constants";
import { Button } from "../../components/ui";
import { Pagination, StatusBadge, usePaged } from "../dashboard-shared";
import { PAGE_SIZE, PaymentBadge, matchesPay } from "./shared";
import type { PayFilter } from "./shared";

/* ---------- all bookings ---------- */

export default function AdminBookings({
  bookings,
  busyId,
  onStatus,
  onPayment,
  onRefund,
}: {
  bookings: AdminBooking[];
  busyId: number | null;
  onStatus: (b: AdminBooking, status: string) => void;
  onPayment: (b: AdminBooking, status: string) => void;
  onRefund: (b: AdminBooking) => void;
}) {
  const [bkFilter, setBkFilter] = useState<string>("all");
  const [payFilter, setPayFilter] = useState<PayFilter>("all");
  const filtered = bookings.filter((b) => (bkFilter === "all" || b.status === bkFilter) && matchesPay(b, payFilter));
  const { page, pageCount, go, slice } = usePaged(filtered.length, PAGE_SIZE);
  const payCounts = {
    paid: bookings.filter((b) => b.payment_method === "card" && b.payment_status === "paid").length,
    refunded: bookings.filter((b) => b.payment_status === "refunded").length,
    pay_after: bookings.filter((b) => b.payment_method === "cod" || b.payment_method === "upi").length,
    pending: bookings.filter((b) => b.payment_method === "card" && b.payment_status === "pending").length,
  };

  return (
    <div>
      <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-brand-950">
        <CalendarCheck className="h-5 w-5 text-brand-700" /> All bookings ({bookings.length})
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        Every booking on the platform — drive status and reconcile online payments from here.
      </p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-400">Status</span>
        {["all", ...Object.keys(BOOKING_STATUSES)].map((s) => (
          <button
            key={s}
            onClick={() => setBkFilter(s)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
              bkFilter === s ? "bg-brand-800 text-white" : "bg-brand-900/5 text-slate-600 hover:bg-brand-900/10"
            }`}
          >
            {s === "all"
              ? `All (${bookings.length})`
              : `${BOOKING_STATUSES[s]?.label ?? s} (${bookings.filter((b) => b.status === s).length})`}
          </button>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
          <CreditCard className="h-3.5 w-3.5" /> Payment
        </span>
        {(
          [
            { id: "all", label: `All (${bookings.length})` },
            { id: "paid", label: `Online paid (${payCounts.paid})` },
            { id: "refunded", label: `Refunded (${payCounts.refunded})` },
            { id: "pay_after", label: `Pay after service (${payCounts.pay_after})` },
            { id: "pending", label: `Pending (${payCounts.pending})` },
          ] as { id: PayFilter; label: string }[]
        ).map((f) => (
          <button
            key={f.id}
            onClick={() => setPayFilter(f.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
              payFilter === f.id ? "bg-brand-800 text-white" : "bg-brand-900/5 text-slate-600 hover:bg-brand-900/10"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-brand-900/8 bg-white shadow-soft">
        <table className="w-full min-w-[840px] text-left text-sm">
          <thead className="bg-brand-50 text-xs font-bold uppercase tracking-wide text-brand-700">
            <tr>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Slot</th>
              <th className="px-4 py-3">Pro</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-900/5">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                  No bookings match these filters.
                </td>
              </tr>
            ) : (
              slice(filtered).map((b) => (
                <tr key={b.id} className="transition-colors hover:bg-brand-50/50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-brand-950">{b.service_name}</p>
                    <p className="text-[11px] text-slate-400">{b.booking_code}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {b.customer_name}
                    <p className="text-[11px] text-slate-400">{b.customer_phone}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {formatSlotDate(b.slot_date)} · {b.slot_time}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{b.provider_name ?? "Unassigned"}</td>
                  <td className="px-4 py-3 text-right font-bold text-brand-800">{formatINR(b.total_price)}</td>
                  <td className="px-4 py-3">
                    <PaymentBadge status={b.payment_status} method={b.payment_method} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={b.status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      {b.payment_method === "card" && b.payment_status !== "paid" ? (
                        <Button size="sm" variant="outline" loading={busyId === b.id} onClick={() => onPayment(b, "paid")}>
                          Mark paid
                        </Button>
                      ) : null}
                      {b.payment_status === "paid" ? (
                        <Button size="sm" variant="ghost" loading={busyId === b.id} onClick={() => onRefund(b)}>
                          <RotateCcw className="h-4 w-4" /> Refund
                        </Button>
                      ) : null}
                      {b.status === "confirmed" ? (
                        <Button size="sm" variant="outline" loading={busyId === b.id} onClick={() => onStatus(b, "in_progress")}>
                          Start
                        </Button>
                      ) : null}
                      {b.status === "in_progress" ? (
                        <Button size="sm" loading={busyId === b.id} onClick={() => onStatus(b, "completed")}>
                          Complete
                        </Button>
                      ) : null}
                      {b.status === "confirmed" || b.status === "in_progress" ? (
                        <Button size="sm" variant="ghost" loading={busyId === b.id} onClick={() => onStatus(b, "cancelled")}>
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {filtered.length > 0 ? (
          <Pagination page={page} pageCount={pageCount} total={filtered.length} pageSize={PAGE_SIZE} onPage={go} />
        ) : null}
      </div>
    </div>
  );
}
