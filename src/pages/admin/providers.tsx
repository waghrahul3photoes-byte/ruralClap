import { useState } from "react";
import { BadgeCheck, CheckCircle2, PauseCircle, PlayCircle, Search, Users } from "lucide-react";
import type { AdminProvider } from "../../lib/types";
import { fmtRating, formatINR, initials } from "../../lib/utils";
import { Badge, Button, ConfirmDialog, Input } from "../../components/ui";
import { Pagination, usePaged } from "../dashboard-shared";
import { PAGE_SIZE } from "./shared";

/* ---------- professionals directory ---------- */

export default function AdminProviders({
  providers,
  proFilter,
  onProFilter,
  proQ,
  onProQ,
  busyId,
  onVerify,
  onHold,
}: {
  providers: AdminProvider[];
  proFilter: "all" | "pending" | "active" | "suspended";
  onProFilter: (f: "all" | "pending" | "active" | "suspended") => void;
  proQ: string;
  onProQ: (q: string) => void;
  busyId: number | null;
  onVerify: (p: AdminProvider, approved: boolean) => void;
  onHold: (p: AdminProvider, status: "active" | "suspended") => void;
}) {
  const q = proQ.trim().toLowerCase();
  const filtered = providers.filter((p) => {
    if (proFilter === "pending" && p.verified) return false;
    if (proFilter === "active" && !(p.verified && p.status !== "suspended")) return false;
    if (proFilter === "suspended" && p.status !== "suspended") return false;
    if (q && !`${p.name} ${p.phone ?? ""} ${p.locality ?? ""} ${p.user_email ?? ""}`.toLowerCase().includes(q))
      return false;
    return true;
  });
  const { page, pageCount, go, slice } = usePaged(filtered.length, PAGE_SIZE);
  const [holdTarget, setHoldTarget] = useState<AdminProvider | null>(null);
  const held = providers.filter((x) => x.status === "suspended").length;
  const pending = providers.filter((x) => !x.verified).length;
  const active = providers.filter((x) => x.verified && x.status !== "suspended").length;

  return (
    <div>
      <h2 className="mb-1 flex flex-wrap items-center gap-2 text-lg font-extrabold text-brand-950">
        <Users className="h-5 w-5 text-brand-700" /> Professionals
        <span className="rounded-full bg-brand-900/5 px-2 py-0.5 text-xs font-bold text-slate-500">
          {providers.length} total
        </span>
        {held > 0 ? (
          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">{held} on hold</span>
        ) : null}
        {pending > 0 ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">
            {pending} pending
          </span>
        ) : null}
      </h2>
      <p className="mb-4 text-xs text-slate-500">
        Full partner directory — verify applications, <span className="font-bold text-brand-900">hold</span> a
        professional to pause new job assignments, or release them back into the marketplace.
      </p>

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(["all", "pending", "active", "suspended"] as const).map((f) => (
            <button
              key={f}
              onClick={() => onProFilter(f)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                proFilter === f ? "bg-brand-800 text-white" : "bg-brand-900/5 text-slate-600 hover:bg-brand-900/10"
              }`}
            >
              {f === "all"
                ? `All (${providers.length})`
                : f === "pending"
                  ? `Pending (${pending})`
                  : f === "active"
                    ? `Active (${active})`
                    : `On hold (${held})`}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={proQ}
            onChange={(e) => onProQ(e.target.value)}
            placeholder="Search name, phone, locality…"
            className="w-full pl-9 sm:w-64"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-brand-900/8 bg-white shadow-soft">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-brand-50 text-xs font-bold uppercase tracking-wide text-brand-700">
            <tr>
              <th className="px-4 py-3">Professional</th>
              <th className="px-4 py-3">Services</th>
              <th className="px-4 py-3">Rating</th>
              <th className="px-4 py-3 text-right">Jobs</th>
              <th className="px-4 py-3 text-right">Earned</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-900/5">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-400">
                  No professionals match this filter.
                </td>
              </tr>
            ) : (
              slice(filtered).map((p) => {
                const isHeld = p.status === "suspended";
                const pendingPro = !p.verified;
                return (
                  <tr key={p.id} className={`transition-colors ${isHeld ? "bg-rose-50/60" : "hover:bg-brand-50/50"}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-xs font-extrabold text-white ${
                            isHeld ? "opacity-70" : ""
                          }`}
                        >
                          {initials(p.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-brand-950">{p.name}</p>
                            {p.verified ? (
                              <Badge className="bg-emerald-100 text-emerald-700">
                                <BadgeCheck className="h-3 w-3" /> Verified
                              </Badge>
                            ) : (
                              <Badge className="bg-amber-100 text-amber-700">Pending</Badge>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {p.phone ?? "—"}
                            {p.locality ? ` · ${p.locality}` : ""}
                            {p.experience_years ? ` · ${p.experience_years} yrs exp` : ""}
                            {p.service_areas && p.service_areas.length > 0
                              ? ` · serves ${p.service_areas.length} area${p.service_areas.length === 1 ? "" : "s"}`
                              : " · coverage not set"}
                          </p>
                          {p.user_email ? <p className="truncate text-[11px] text-slate-400">{p.user_email}</p> : null}
                        </div>
                      </div>
                    </td>
                    <td className="max-w-[220px] px-4 py-3">
                      {p.category_names && p.category_names.length > 0 ? (
                        <p className="line-clamp-2 text-xs text-slate-600">{p.category_names.join(", ")}</p>
                      ) : (
                        <p className="text-xs text-slate-400">{p.service_ids.length} categories</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-amber-600">{fmtRating(p.rating)}</span>
                      <span className="text-xs text-slate-400"> ({p.reviews_count})</span>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600">{p.total_jobs ?? 0}</td>
                    <td className="px-4 py-3 text-right font-bold text-brand-800">{formatINR(p.earned ?? 0)}</td>
                    <td className="px-4 py-3">
                      {isHeld ? (
                        <Badge className="bg-rose-100 text-rose-700">
                          <PauseCircle className="h-3 w-3" /> On hold
                        </Badge>
                      ) : p.verified ? (
                        <Badge className="bg-emerald-100 text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Active
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-100 text-amber-700">Awaiting review</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        {pendingPro ? (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              loading={busyId === p.id}
                              onClick={() => onVerify(p, false)}
                            >
                              Reject
                            </Button>
                            <Button size="sm" loading={busyId === p.id} onClick={() => onVerify(p, true)}>
                              <BadgeCheck className="h-4 w-4" /> Approve
                            </Button>
                          </>
                        ) : isHeld ? (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyId === p.id}
                            onClick={() => onHold(p, "active")}
                          >
                            <PlayCircle className="h-4 w-4" /> Release
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" loading={busyId === p.id} onClick={() => setHoldTarget(p)}>
                            <PauseCircle className="h-4 w-4" /> Hold
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        {filtered.length > 0 ? (
          <Pagination page={page} pageCount={pageCount} total={filtered.length} pageSize={PAGE_SIZE} onPage={go} />
        ) : null}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">
        Holding a professional pauses new job assignments and their job/payout actions — existing bookings stay
        untouched and can be managed in the Bookings tab.
      </p>

      {/* Hold confirmation */}
      <ConfirmDialog
        open={holdTarget !== null}
        title="Hold this professional?"
        message={`${holdTarget?.name ?? ""} will stop receiving new jobs until you release them. Existing bookings stay untouched.`}
        confirmLabel="Hold professional"
        onConfirm={() => {
          if (holdTarget) onHold(holdTarget, "suspended");
          setHoldTarget(null);
        }}
        onCancel={() => setHoldTarget(null)}
      />
    </div>
  );
}
