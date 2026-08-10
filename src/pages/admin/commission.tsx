import { CheckCircle2, Percent, Search, Users } from "lucide-react";
import type { AdminProvider, AdminService } from "../../lib/types";
import { formatINR } from "../../lib/utils";
import { Button, FilterPills, Input } from "../../components/ui";
import { Pagination, usePaged } from "../dashboard-shared";
import { COMMISSION_PAGE_SIZE, PAGE_SIZE, TableShell } from "./shared";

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
  providers,
  proQ,
  onProQ,
  proCommDraft,
  onProCommDraft,
  proBusyId,
  savedProId,
  onSavePro,
}: {
  services: AdminService[];
  catFilter: string;
  onCatFilter: (c: string) => void;
  commDraft: Record<number, string>;
  onCommDraft: (d: Record<number, string>) => void;
  busyId: number | null;
  savedId: number | null;
  onSave: (s: AdminService) => void;
  providers: AdminProvider[];
  proQ: string;
  onProQ: (q: string) => void;
  proCommDraft: Record<number, string>;
  onProCommDraft: (d: Record<number, string>) => void;
  proBusyId: number | null;
  savedProId: number | null;
  onSavePro: (p: AdminProvider) => void;
}) {
  const filtered = services.filter((s) => catFilter === "all" || s.category_name === catFilter);
  const { page, pageCount, go, slice } = usePaged(filtered.length, COMMISSION_PAGE_SIZE);

  const pq = proQ.trim().toLowerCase();
  const proRows = providers.filter(
    (p) => !pq || `${p.name} ${p.locality ?? ""} ${p.user_email ?? ""}`.toLowerCase().includes(pq)
  );
  const { page: proPage, pageCount: proPageCount, go: proGo, slice: proSlice } = usePaged(proRows.length, PAGE_SIZE);
  const overridden = providers.filter((p) => p.commission_percent != null).length;

  return (
    <div>
      <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-brand-950">
        <Percent className="h-5 w-5 text-brand-700" /> Commission settings
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        Platform commission % per service — applies to{" "}
        <span className="font-bold text-brand-900">new bookings only</span>. Existing bookings keep the fee frozen at
        booking time.
      </p>

      <div className="mb-3 flex flex-wrap gap-2">
        <FilterPills
          value={catFilter}
          onChange={onCatFilter}
          options={[
            { id: "all", label: `All (${services.length})` },
            ...Array.from(new Set(services.map((s) => s.category_name))).map((c) => ({ id: c, label: c })),
          ]}
        />
      </div>

      <TableShell
        minWidth={640}
        head={
          <>
            <th className="px-4 py-3">Service</th>
            <th className="px-4 py-3 text-right">Price</th>
            <th className="px-4 py-3 text-right">Platform fee / visit</th>
            <th className="px-4 py-3 text-right">Commission %</th>
            <th className="px-4 py-3 text-right">Save</th>
          </>
        }
      >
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
        footer={
          <Pagination
            page={page}
            pageCount={pageCount}
            total={filtered.length}
            pageSize={COMMISSION_PAGE_SIZE}
            onPage={go}
          />
        }
      </TableShell>

      {/* Per-professional overrides — beats the service default for that pro's bookings */}
      <div className="mt-8">
        <h3 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-brand-950">
          <Users className="h-5 w-5 text-brand-700" /> Professional overrides
          {overridden > 0 ? (
            <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-bold text-brand-800">
              {overridden} set
            </span>
          ) : null}
        </h3>
        <p className="mb-4 text-xs text-slate-500">
          Give a specific professional their own commission % — it{" "}
          <span className="font-bold text-brand-900">beats the service default</span> for their bookings. Clear the
          field and save to inherit the service commission again. New bookings only.
        </p>
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={proQ}
            onChange={(e) => onProQ(e.target.value)}
            placeholder="Search professional…"
            className="w-full pl-9 sm:w-72"
          />
        </div>
        <TableShell
          minWidth={640}
          head={
            <>
              <th className="px-4 py-3">Professional</th>
              <th className="px-4 py-3 text-right">Current commission</th>
              <th className="px-4 py-3 text-right">Override %</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </>
          }
        >
          <tbody className="divide-y divide-brand-900/5">
              {proRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-400">
                    No professionals match this search.
                  </td>
                </tr>
              ) : (
                proSlice(proRows).map((p) => {
                  const hasOverride = p.commission_percent != null;
                  const draft = proCommDraft[p.id] ?? (hasOverride ? String(p.commission_percent) : "");
                  return (
                    <tr key={p.id} className="transition-colors hover:bg-brand-50/50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-brand-950">{p.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {p.locality ?? "Nashik"}
                          {p.verified ? "" : " · pending"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {hasOverride ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-100 px-2 py-0.5 text-xs font-bold text-brand-800">
                            {p.commission_percent}%
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-slate-400">Inherits service %</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            step={0.5}
                            placeholder="Inherit"
                            value={draft}
                            onChange={(e) => onProCommDraft({ ...proCommDraft, [p.id]: e.target.value })}
                            className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-sm font-bold outline-none transition-colors placeholder:font-normal placeholder:text-slate-300 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                          />
                          <span className="text-xs font-bold text-slate-400">%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {savedProId === p.id ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                            <CheckCircle2 className="h-4 w-4" /> Saved
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant={hasOverride && draft === "" ? "ghost" : "outline"}
                            loading={proBusyId === p.id}
                            disabled={!hasOverride && draft === ""}
                            onClick={() => onSavePro(p)}
                          >
                            {hasOverride && draft === "" ? "Remove override" : "Save"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          footer={
            <Pagination
              page={proPage}
              pageCount={proPageCount}
              total={proRows.length}
              pageSize={PAGE_SIZE}
              onPage={proGo}
            />
          }
        </TableShell>
      </div>
    </div>
  );
}
