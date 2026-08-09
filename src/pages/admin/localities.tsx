import { useMemo, useState } from "react";
import { CheckCircle2, MapPin, Pencil, Plus, Search, X } from "lucide-react";
import type { AdminLocality } from "../../lib/types";
import { api } from "../../lib/api";
import { Badge, Button, ConfirmDialog, Field, Input } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { Pagination, usePaged } from "../dashboard-shared";
import { PAGE_SIZE } from "./shared";

/* ---------- locations (service areas) management ---------- */

type LocalityForm = {
  name: string;
  pincode: string;
  sortOrder: string;
  lat: string;
  lng: string;
};

const EMPTY_FORM: LocalityForm = { name: "", pincode: "", sortOrder: "0", lat: "", lng: "" };

export default function AdminLocations({
  localities,
  onMutated,
}: {
  localities: AdminLocality[];
  onMutated: () => void;
}) {
  const { notify } = useToast();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<AdminLocality | "new" | null>(null);
  const [form, setForm] = useState<LocalityForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [activeTarget, setActiveTarget] = useState<AdminLocality | null>(null);

  const query = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      localities.filter((l) => {
        if (query && !`${l.name} ${l.pincode ?? ""}`.toLowerCase().includes(query)) return false;
        return true;
      }),
    [localities, query]
  );
  const { page, pageCount, go, slice } = usePaged(filtered.length, PAGE_SIZE);
  const activeCount = localities.filter((l) => l.active).length;
  const offCount = localities.length - activeCount;

  const openNew = () => {
    setForm({ ...EMPTY_FORM });
    setEditing("new");
  };

  const openEdit = (l: AdminLocality) => {
    setForm({
      name: l.name,
      pincode: l.pincode ?? "",
      sortOrder: String(l.sort_order),
      lat: l.lat != null ? String(l.lat) : "",
      lng: l.lng != null ? String(l.lng) : "",
    });
    setEditing(l);
  };

  const submit = async () => {
    if (!form.name.trim()) {
      notify("A locality name is required.", "info");
      return;
    }
    const coord = (v: string) => (v.trim() === "" ? null : Number(v));
    const body = {
      name: form.name.trim(),
      pincode: form.pincode.trim() || null,
      sortOrder: Number(form.sortOrder) || 0,
      lat: coord(form.lat),
      lng: coord(form.lng),
    };
    setSaving(true);
    try {
      if (editing === "new") {
        await api(`/admin/localities`, { method: "POST", body });
        notify("Locality added to the coverage list.", "success");
      } else if (editing) {
        await api(`/admin/localities/${editing.id}`, { method: "PUT", body });
        notify("Locality updated.", "success");
      }
      setEditing(null);
      onMutated();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (l: AdminLocality) => {
    const next = !l.active;
    setBusyId(l.id);
    try {
      await api(`/admin/localities/${l.id}/active`, { method: "POST", body: { active: next } });
      notify(next ? `"${l.name}" is live again.` : `"${l.name}" is deactivated.`, "success");
      onMutated();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
            <MapPin className="h-5 w-5 text-brand-700" /> Locations
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {activeCount} live · {offCount} deactivated — these power the booking dropdown, the footer and the landing
            coverage badge.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Add locality
        </Button>
      </div>

      <div className="mb-3 mt-4 flex justify-end">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search localities…"
            className="w-full pl-9 sm:w-64"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-brand-900/8 bg-white shadow-soft">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-brand-50 text-xs font-bold uppercase tracking-wide text-brand-700">
            <tr>
              <th className="px-4 py-3">Locality</th>
              <th className="px-4 py-3">Pincode</th>
              <th className="px-4 py-3 text-center">Sort</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-900/5">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">
                  No localities match this search.
                </td>
              </tr>
            ) : (
              slice(filtered).map((l) => (
                <tr key={l.id} className={`transition-colors ${l.active ? "hover:bg-brand-50/50" : "bg-slate-50/60"}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                        <MapPin className="h-4 w-4" />
                      </span>
                      <p
                        className={`font-semibold ${l.active ? "text-brand-950" : "text-slate-400 line-through decoration-slate-300"}`}
                      >
                        {l.name}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {l.pincode ? (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-600">
                        {l.pincode}
                      </span>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center text-slate-600">{l.sort_order}</td>
                  <td className="px-4 py-3">
                    {l.active ? (
                      <Badge className="bg-emerald-100 text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Live
                      </Badge>
                    ) : (
                      <Badge className="bg-slate-200 text-slate-500">Deactivated</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => openEdit(l)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" loading={busyId === l.id} onClick={() => setActiveTarget(l)}>
                        {l.active ? "Deactivate" : "Activate"}
                      </Button>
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

      {/* Add / edit modal */}
      {editing ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/50 p-4 backdrop-blur-sm"
          onClick={() => setEditing(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md animate-pop overflow-y-auto rounded-3xl bg-white p-6 shadow-lift"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-brand-950">
                {editing === "new" ? "Add a locality" : `Edit ${editing.name}`}
              </h3>
              <button
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-brand-900/5 hover:text-brand-950"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <Field label="Locality name">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Dwarka Corner"
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Pincode">
                  <Input
                    value={form.pincode}
                    onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                    placeholder="e.g. 422101"
                    inputMode="numeric"
                    maxLength={6}
                  />
                </Field>
                <Field label="Sort order">
                  <Input
                    type="number"
                    min={0}
                    value={form.sortOrder}
                    onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Latitude (optional)" hint="Centre point for pro coverage checks">
                  <Input
                    value={form.lat}
                    onChange={(e) => setForm({ ...form, lat: e.target.value })}
                    placeholder="e.g. 19.9975"
                    inputMode="decimal"
                  />
                </Field>
                <Field label="Longitude (optional)" hint="Centre point for pro coverage checks">
                  <Input
                    value={form.lng}
                    onChange={(e) => setForm({ ...form, lng: e.target.value })}
                    placeholder="e.g. 73.7898"
                    inputMode="decimal"
                  />
                </Field>
              </div>
              <p className="rounded-xl bg-brand-50 p-3 text-xs leading-relaxed text-slate-500">
                Live localities appear in the booking address dropdown, the site footer and the landing coverage badge.
                Coordinates let professionals draw coverage on a map — customers outside a pro's drawn areas can't book
                them.
              </p>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button loading={saving} onClick={submit}>
                {editing === "new" ? (
                  <>
                    <Plus className="h-4 w-4" /> Add locality
                  </>
                ) : (
                  "Save changes"
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Toggle confirmation */}
      <ConfirmDialog
        open={activeTarget !== null}
        title={activeTarget?.active ? "Deactivate this locality?" : "Reactivate this locality?"}
        message={
          activeTarget?.active
            ? `"${activeTarget.name}"? Customers can no longer pick it when booking, and it drops off the footer. Existing bookings keep their stored locality — nothing breaks.`
            : `"${activeTarget?.name ?? ""}" rejoins the coverage list, the booking dropdown and the footer.`
        }
        confirmLabel={activeTarget?.active ? "Deactivate" : "Activate"}
        loading={busyId === activeTarget?.id}
        onConfirm={() => activeTarget && toggleActive(activeTarget)}
        onCancel={() => setActiveTarget(null)}
      />
    </div>
  );
}
