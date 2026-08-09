import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Layers, Pencil, Plus, Search, Sparkles, X } from "lucide-react";
import type { AdminCategory, AdminService } from "../../lib/types";
import { api } from "../../lib/api";
import { formatINR } from "../../lib/utils";
import { Badge, Button, ConfirmDialog, Field, Input, Select, Textarea } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { Pagination, usePaged } from "../dashboard-shared";
import { PAGE_SIZE } from "./shared";

/* ---------- service catalog management ---------- */

type ServiceForm = {
  name: string;
  nameMarathi: string;
  categoryId: string;
  price: string;
  unit: string;
  durationMinutes: string;
  popular: boolean;
  commissionPercent: string;
  description: string;
};

const EMPTY_FORM: ServiceForm = {
  name: "",
  nameMarathi: "",
  categoryId: "",
  price: "",
  unit: "per visit",
  durationMinutes: "60",
  popular: false,
  commissionPercent: "15",
  description: "",
};

export default function AdminServices({ services, onMutated }: { services: AdminService[]; onMutated: () => void }) {
  const { notify } = useToast();
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [editing, setEditing] = useState<AdminService | "new" | null>(null);
  const [form, setForm] = useState<ServiceForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [activeTarget, setActiveTarget] = useState<AdminService | null>(null);

  useEffect(() => {
    api<AdminCategory[]>("/categories")
      .then((rows) => {
        setCats(rows);
        setForm((f) => (f.categoryId ? f : { ...f, categoryId: String(rows[0]?.id ?? "") }));
      })
      .catch(() => notify("Couldn't load the category list.", "info"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const query = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      services.filter((s) => {
        if (catFilter !== "all" && s.category_slug !== catFilter) return false;
        if (query && !`${s.name} ${s.name_marathi ?? ""} ${s.slug} ${s.category_name}`.toLowerCase().includes(query))
          return false;
        return true;
      }),
    [services, catFilter, query]
  );
  const { page, pageCount, go, slice } = usePaged(filtered.length, PAGE_SIZE);
  const activeCount = services.filter((s) => s.active).length;
  const offCount = services.length - activeCount;

  const openNew = () => {
    setForm({ ...EMPTY_FORM, categoryId: String(cats[0]?.id ?? "") });
    setEditing("new");
  };

  const openEdit = (s: AdminService) => {
    setForm({
      name: s.name,
      nameMarathi: s.name_marathi ?? "",
      categoryId: String(s.category_id),
      price: String(s.price),
      unit: s.unit,
      durationMinutes: String(s.duration_minutes),
      popular: s.popular,
      commissionPercent: String(s.commission_percent),
      description: s.description ?? "",
    });
    // The public category list only shows live masters — keep a deactivated one
    // visible in the dropdown so editing this service doesn't blank the select.
    setCats((prev) =>
      prev.some((x) => x.id === s.category_id)
        ? prev
        : [
            ...prev,
            {
              id: s.category_id,
              name: s.category_name,
              slug: s.category_slug,
              name_marathi: null,
              tagline: null,
              icon: null,
              color: null,
              keywords: "",
              sort_order: 0,
              active: false,
              service_count: 0,
              starting_price: null,
            },
          ]
    );
    setEditing(s);
  };

  const submit = async () => {
    const price = Number(form.price);
    const dur = Number(form.durationMinutes);
    if (
      !form.name.trim() ||
      !form.categoryId ||
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isInteger(dur) ||
      dur < 15 ||
      dur > 600
    ) {
      notify("Name, category, price (₹1+) and duration (15–600 min) are required.", "info");
      return;
    }
    const pct = Number(form.commissionPercent);
    const body = {
      name: form.name.trim(),
      nameMarathi: form.nameMarathi.trim() || null,
      categoryId: Number(form.categoryId),
      price,
      unit: form.unit.trim() || "per visit",
      durationMinutes: dur,
      popular: form.popular,
      description: form.description.trim() || null,
      ...(editing === "new" ? { commissionPercent: Number.isFinite(pct) ? pct : 15 } : {}),
    };
    setSaving(true);
    try {
      if (editing === "new") {
        await api(`/admin/services`, { method: "POST", body });
        notify("Service added to the catalog.", "success");
      } else if (editing) {
        await api(`/admin/services/${editing.id}`, { method: "PUT", body });
        notify("Service updated.", "success");
      }
      setEditing(null);
      onMutated();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (s: AdminService) => {
    const next = !s.active;
    setBusyId(s.id);
    try {
      await api(`/admin/services/${s.id}/active`, { method: "POST", body: { active: next } });
      notify(next ? `"${s.name}" is live again.` : `"${s.name}" deactivated.`, "success");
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
            <Layers className="h-5 w-5 text-brand-700" /> Service catalog
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {activeCount} live · {offCount} deactivated — new services appear instantly across the app.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Add service
        </Button>
      </div>

      <div className="mb-3 mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {["all", ...Array.from(new Set(services.map((s) => s.category_slug)))].map((c) => (
            <button
              key={c}
              onClick={() => setCatFilter(c)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                catFilter === c ? "bg-brand-800 text-white" : "bg-brand-900/5 text-slate-600 hover:bg-brand-900/10"
              }`}
            >
              {c === "all"
                ? `All (${services.length})`
                : (services.find((s) => s.category_slug === c)?.category_name ?? c)}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search services…"
            className="w-full pl-9 sm:w-64"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-brand-900/8 bg-white shadow-soft">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-brand-50 text-xs font-bold uppercase tracking-wide text-brand-700">
            <tr>
              <th className="px-4 py-3">Service</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3 text-right">Price</th>
              <th className="px-4 py-3 text-right">Duration</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-900/5">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                  No services match this filter.
                </td>
              </tr>
            ) : (
              slice(filtered).map((s) => (
                <tr key={s.id} className={`transition-colors ${s.active ? "hover:bg-brand-50/50" : "bg-slate-50/60"}`}>
                  <td className="px-4 py-3">
                    <p
                      className={`font-semibold ${s.active ? "text-brand-950" : "text-slate-400 line-through decoration-slate-300"}`}
                    >
                      {s.name}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {s.slug}
                      {s.name_marathi ? ` · ${s.name_marathi}` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{s.category_name}</td>
                  <td className="px-4 py-3 text-right">
                    <span className="font-bold text-brand-800">{formatINR(s.price)}</span>
                    <span className="text-[11px] text-slate-400"> / {s.unit}</span>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-brand-600" /> {s.duration_minutes} min
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {s.popular ? (
                      <Badge className="mr-1 bg-amber-100 text-amber-700">
                        <Sparkles className="h-3 w-3" /> Popular
                      </Badge>
                    ) : null}
                    {s.active ? (
                      <Badge className="bg-emerald-100 text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Live
                      </Badge>
                    ) : (
                      <Badge className="bg-slate-200 text-slate-500">Deactivated</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => openEdit(s)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" loading={busyId === s.id} onClick={() => setActiveTarget(s)}>
                        {s.active ? "Deactivate" : "Activate"}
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
            className="max-h-[90vh] w-full max-w-lg animate-pop overflow-y-auto rounded-3xl bg-white p-6 shadow-lift"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-brand-950">
                {editing === "new" ? "Add a service" : `Edit ${editing.name}`}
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
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Service name">
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Geyser repair"
                  />
                </Field>
                <Field label="Name in Marathi (optional)">
                  <Input
                    value={form.nameMarathi}
                    onChange={(e) => setForm({ ...form, nameMarathi: e.target.value })}
                    placeholder="e.g. गीझर दुरुस्ती"
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Category">
                  <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                    <option value="">Select category…</option>
                    {cats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Price (₹)">
                  <Input
                    type="number"
                    min={1}
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    placeholder="499"
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Duration (minutes)">
                  <Input
                    type="number"
                    min={15}
                    max={600}
                    value={form.durationMinutes}
                    onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
                  />
                </Field>
                <Field label="Unit">
                  <Input
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    placeholder="per visit"
                  />
                </Field>
              </div>
              <Field label="Description">
                <Textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="What the service includes…"
                />
              </Field>
              <div className="flex flex-wrap items-center gap-5">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-brand-900">
                  <input
                    type="checkbox"
                    checked={form.popular}
                    onChange={(e) => setForm({ ...form, popular: e.target.checked })}
                    className="h-4 w-4 accent-brand-700"
                  />
                  Show in “Popular services”
                </label>
                {editing === "new" ? (
                  <label className="flex items-center gap-2 text-sm font-semibold text-brand-900">
                    Commission %
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      step={0.5}
                      value={form.commissionPercent}
                      onChange={(e) => setForm({ ...form, commissionPercent: e.target.value })}
                      className="w-20"
                    />
                  </label>
                ) : (
                  <p className="text-xs text-slate-400">
                    Commission {form.commissionPercent}% — adjust it in the Commission tab.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button loading={saving} onClick={submit}>
                {editing === "new" ? (
                  <>
                    <Plus className="h-4 w-4" /> Add service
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
        title={activeTarget?.active ? "Deactivate this service?" : "Reactivate this service?"}
        message={
          activeTarget?.active
            ? `"${activeTarget.name}" disappears from the catalog and stops new bookings — existing bookings stay untouched.`
            : `"${activeTarget?.name ?? ""}" will rejoin the catalog and accept new bookings.`
        }
        confirmLabel={activeTarget?.active ? "Deactivate" : "Activate"}
        loading={busyId === activeTarget?.id}
        onConfirm={() => activeTarget && toggleActive(activeTarget)}
        onCancel={() => setActiveTarget(null)}
      />
    </div>
  );
}
