import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Layers, Pencil, Plus, Sparkles } from "lucide-react";
import type { AdminCategory, AdminService } from "../../lib/types";
import { api } from "../../lib/api";
import { formatINR } from "../../lib/utils";
import { Badge, Button, ConfirmDialog, FilterPills } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { Pagination, usePaged } from "../dashboard-shared";
import { PAGE_SIZE, SearchInput, TableShell, useCrudEditor } from "./shared";
import { ServiceEditor, EMPTY_SERVICE_FORM, type ServiceForm } from "./ServiceEditor";

/* ---------- service catalog management ---------- */

export default function AdminServices({ services, onMutated }: { services: AdminService[]; onMutated: () => void }) {
  const { notify } = useToast();
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [activeTarget, setActiveTarget] = useState<AdminService | null>(null);

  const editor = useCrudEditor<AdminService, ServiceForm>({
    emptyForm: EMPTY_SERVICE_FORM,
    toForm: (s) => ({
      name: s.name,
      nameMarathi: s.name_marathi ?? "",
      categoryId: String(s.category_id),
      price: String(s.price),
      unit: s.unit,
      durationMinutes: String(s.duration_minutes),
      popular: s.popular,
      commissionPercent: String(s.commission_percent),
      description: s.description ?? "",
    }),
    save: async (f, editing) => {
      const price = Number(f.price);
      const dur = Number(f.durationMinutes);
      if (
        !f.name.trim() ||
        !f.categoryId ||
        !Number.isFinite(price) ||
        price <= 0 ||
        !Number.isInteger(dur) ||
        dur < 15 ||
        dur > 600
      ) {
        notify("Name, category, price (₹1+) and duration (15–600 min) are required.", "info");
        return false;
      }
      const pct = Number(f.commissionPercent);
      const body = {
        name: f.name.trim(),
        nameMarathi: f.nameMarathi.trim() || null,
        categoryId: Number(f.categoryId),
        price,
        unit: f.unit.trim() || "per visit",
        durationMinutes: dur,
        popular: f.popular,
        description: f.description.trim() || null,
        ...(editing === "new" ? { commissionPercent: Number.isFinite(pct) ? pct : 15 } : {}),
      };
      if (editing === "new") {
        await api(`/admin/services`, { method: "POST", body });
        notify("Service added to the catalog.", "success");
      } else {
        await api(`/admin/services/${editing.id}`, { method: "PUT", body });
        notify("Service updated.", "success");
      }
    },
    onSaved: onMutated,
    notify,
  });

  useEffect(() => {
    api<AdminCategory[]>("/categories")
      .then((rows) => {
        setCats(rows);
        editor.setForm((f) => (f.categoryId ? f : { ...f, categoryId: String(rows[0]?.id ?? "") }));
      })
      .catch(() => notify("Couldn't load the category list.", "info"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openNew = () => {
    editor.openNew();
    editor.setForm((f) => ({ ...f, categoryId: String(cats[0]?.id ?? "") }));
  };

  const openEdit = (s: AdminService) => {
    editor.openEdit(s);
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
          <FilterPills
            value={catFilter}
            onChange={setCatFilter}
            options={[
              { id: "all", label: `All (${services.length})` },
              ...Array.from(new Set(services.map((s) => s.category_slug))).map((c) => ({
                id: c,
                label: services.find((s) => s.category_slug === c)?.category_name ?? c,
              })),
            ]}
          />
        </div>
        <SearchInput value={q} onChange={setQ} placeholder="Search services…" />
      </div>

      <TableShell
        minWidth={820}
        head={
          <>
            <th className="px-4 py-3">Service</th>
            <th className="px-4 py-3">Category</th>
            <th className="px-4 py-3 text-right">Price</th>
            <th className="px-4 py-3 text-right">Duration</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </>
        }
      >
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
        footer=
        {filtered.length > 0 ? (
          <Pagination page={page} pageCount={pageCount} total={filtered.length} pageSize={PAGE_SIZE} onPage={go} />
        ) : null}
      </TableShell>

      {/* Add / edit modal */}
      {editor.editing ? <ServiceEditor editor={editor} cats={cats} /> : null}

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
