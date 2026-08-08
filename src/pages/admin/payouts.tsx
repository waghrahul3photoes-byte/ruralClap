import { Banknote, CheckCircle2 } from "lucide-react";
import type { AdminPayout } from "../../lib/types";
import { formatINR, timeAgo } from "../../lib/utils";
import { Button, EmptyState } from "../../components/ui";
import { Pagination, ProPayoutBadge, usePaged } from "../dashboard-shared";
import { PAGE_SIZE } from "./shared";

/* ---------- payout requests ---------- */

export default function AdminPayouts({
  payouts,
  busyId,
  onStatus,
}: {
  payouts: AdminPayout[];
  busyId: number | null;
  onStatus: (p: AdminPayout, status: string) => void;
}) {
  const { page, pageCount, go, slice } = usePaged(payouts.length, PAGE_SIZE);
  const awaiting = payouts.filter((p) => p.status === "requested" || p.status === "approved").length;

  return (
    <div>
      <h2 className="mb-4 flex items-center gap-2 text-lg font-extrabold text-brand-950">
        <Banknote className="h-5 w-5 text-brand-700" /> Payout requests
        {awaiting > 0 ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">
            {awaiting} awaiting action
          </span>
        ) : null}
      </h2>
      {payouts.length === 0 ? (
        <EmptyState
          icon={<Banknote className="h-10 w-10" />}
          title="No payout requests"
          desc="Withdrawals pros request from their earnings will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-brand-900/8 bg-white shadow-soft">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-brand-50 text-xs font-bold uppercase tracking-wide text-brand-700">
              <tr>
                <th className="px-4 py-3">Professional</th>
                <th className="px-4 py-3">Requested</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-900/5">
              {slice(payouts).map((p) => (
                <tr key={p.id} className="transition-colors hover:bg-brand-50/50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-brand-950">{p.provider_name}</p>
                    <p className="text-[11px] text-slate-400">
                      {p.provider_locality ?? "Nashik"}
                      {p.provider_phone ? ` · ${p.provider_phone}` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{timeAgo(p.created_at)}</td>
                  <td className="px-4 py-3 text-right font-extrabold text-brand-800">{formatINR(p.amount)}</td>
                  <td className="px-4 py-3">
                    <ProPayoutBadge status={p.status} />
                    {p.admin_note ? <p className="mt-1 text-[11px] text-slate-400">{p.admin_note}</p> : null}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      {p.status === "requested" ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busyId === p.id}
                            onClick={() => onStatus(p, "rejected")}
                          >
                            Reject
                          </Button>
                          <Button size="sm" loading={busyId === p.id} onClick={() => onStatus(p, "approved")}>
                            Approve
                          </Button>
                        </>
                      ) : null}
                      {p.status === "approved" ? (
                        <Button size="sm" loading={busyId === p.id} onClick={() => onStatus(p, "paid")}>
                          <CheckCircle2 className="h-4 w-4" /> Mark paid
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={page} pageCount={pageCount} total={payouts.length} pageSize={PAGE_SIZE} onPage={go} />
        </div>
      )}
    </div>
  );
}
