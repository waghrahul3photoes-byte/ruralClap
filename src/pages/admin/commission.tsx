import { CheckCircle2, Percent } from "lucide-react";
import type { AdminService } from "../../lib/types";
import { formatINR } from "../../lib/utils";
import { Button } from "../../components/ui";
import { Pagination, usePaged } from "../dashboard-shared";
import { COMMISSION_PAGE_SIZE } from "./shared";

/* ---------- commission settings ---------- */

export default function AdminCommission({
  services,
  catFilter,
  onCatFilter,
  commDraft,
  onCommDraft,
  busyId,
  savedId,
  onSave,
}: {
  services: AdminService[];
  catFilter: string;
  onCatFilter: (c: string) => void;
  commDraft: Record<number, string>;
  onCommDraft: (d: Record<number, string>) => void;
  busyId: number | null;
  savedId: number | null;
  onSave: (s: AdminService) => void;
}) {
  const filtered = services.filter((s) => catFilter === "all" || s.category_name === catFilter);
  const { page, pageCount, go, slice } = usePaged(filtered.length, COMMISSION_PAGE_SIZE);

  return (
    <div>
      <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-brand-950">
        <Percent className="h-5 w-5 text-brand-700" /> Commission settings
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        Platform commission % per service — applies to <span className="font-bold text-brand-900">new bookings only</span>.
        Existing bookings keep the fee frozen at booking time.
      </p>

      <div className="mb-3 flex flex-wrap gap-2">
        {["all", ...Array.from(new Set(services.map((s) => s.category_name)))].map((c) => (
          <button
            key={c}
            onClick={() => onCatFilter(c)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
              catFilter === c ? "bg-brand-800 text-white" : "bg-brand-900/5 text-slate-600 hover:bg-brand-900/10"
            }`}
          >
            {c === "all" ? `All (${services.length})` : c}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-brand-900/8 bg-white shadow-soft">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-brand-50 text-xs font-bold uppercase tracking-wide text-brand-700">
            <tr>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3 text-right">Price</th>
              <th className="px-4 py-3 text-right">Platform fee / visit</th>
              <th className="px-4 py-3 text-right">Commission %</th>
              <th className="px-4 py-3 text-right">Save</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-900/5">
            {slice(filtered).map((s) => {
              const draft = Number(commDraft[s.id] ?? s.commission_percent);
              return (
                <tr key={s.id} className="transition-colors hover:bg-brand-50/50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-brand-950">{s.name}</p>
                    <p className="text-[11px] text-slate-400">{s.category_name}</p>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-brand-800">{formatINR(s.price)}</td>
                  <td className="px-4 py-3 text-right text-emerald-700">
                    {formatINR(Math.round((s.price * (Number.isFinite(draft) ? draft : 0)) / 100))}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step={0.5}
                        value={commDraft[s.id] ?? s.commission_percent}
                        onChange={(e) => onCommDraft({ ...commDraft, [s.id]: e.target.value })}
                        className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-sm font-bold outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                      />
                      <span className="text-xs font-bold text-slate-400">%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {savedId === s.id ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                        <CheckCircle2 className="h-4 w-4" /> Saved
                      </span>
                    ) : (
                      <Button size="sm" variant="outline" loading={busyId === s.id} onClick={() => onSave(s)}>
                        Save
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pagination page={page} pageCount={pageCount} total={filtered.length} pageSize={COMMISSION_PAGE_SIZE} onPage={go} />
      </div>
    </div>
  );
}
