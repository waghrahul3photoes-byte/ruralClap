import { useMemo, useState } from "react";
import { CheckCircle2, FolderTree, Layers, Pencil, Plus, Search, X } from "lucide-react";
import type { AdminCategory } from "../../lib/types";
import { api } from "../../lib/api";
import { Badge, Button, ConfirmDialog, Field, Input, Textarea } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { Pagination, usePaged } from "../dashboard-shared";
import { CATEGORY_ICONS, DEFAULT_ICON } from "../../lib/constants";
import { PAGE_SIZE } from "./shared";

/* ---------- master services (categories) management ---------- */

type CategoryForm = {
  name: string;
  nameMarathi: string;
  tagline: string;
  icon: string;
  color: string;
  sortOrder: string;
  keywords: string;
};

const EMPTY_FORM: CategoryForm = {
  name: "",
  nameMarathi: "",
  tagline: "",
  icon: "",
  color: "",
  sortOrder: "0",
  keywords: "",
};

export default function AdminCategories({
  categories,
  onMutated,
}: {
  categories: AdminCategory[];
  onMutated: () => void;
}) {
  const { notify } = useToast();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<AdminCategory | "new" | null>(null);
  const [form, setForm] = useState<CategoryForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [activeTarget, setActiveTarget] = useState<AdminCategory | null>(null);

  const iconKeys = useMemo(() => Object.keys(CATEGORY_ICONS), []);

  const query = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      categories.filter((c) => {
        if (query && !`${c.name} ${c.name_marathi ?? ""} ${c.tagline ?? ""} ${c.slug}`.toLowerCase().includes(query))
          return false;
        return true;
      }),
    [categories, query]
  );
  const { page, pageCount, go, slice } = usePaged(filtered.length, PAGE_SIZE);
  const activeCount = categories.filter((c) => c.active).length;
  const offCount = categories.length - activeCount;

  const openNew = () => {
    setForm({ ...EMPTY_FORM });
    setEditing("new");
  };

  const openEdit = (c: AdminCategory) => {
    setForm({
      name: c.name,
      nameMarathi: c.name_marathi ?? "",
      tagline: c.tagline ?? "",
      icon: c.icon ?? "",
      color: c.color ?? "",
      sortOrder: String(c.sort_order),
      keywords: c.keywords,
    });
    setEditing(c);
  };

  const submit = async () => {
    if (!form.name.trim()) {
      notify("Master service name is required.", "info");
      return;
    }
    const body = {
      name: form.name.trim(),
      nameMarathi: form.nameMarathi.trim() || null,
      tagline: form.tagline.trim() || null,
      icon: form.icon || null,
      color: form.color.trim() || null,
      sortOrder: Number(form.sortOrder) || 0,
      keywords: form.keywords.trim(),
    };
    setSaving(true);
    try {
      if (editing === "new") {
        await api(`/admin/categories`, { method: "POST", body });
        notify("Master service added — it's live on the home page.", "success");
      } else if (editing) {
        await api(`/admin/categories/${editing.id}`, { method: "PUT", body });
        notify("Master service updated.", "success");
      }
      setEditing(null);
      onMutated();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: AdminCategory) => {
    const next = !c.active;
    setBusyId(c.id);
    try {
      await api(`/admin/categories/${c.id}/active`, { method: "POST", body: { active: next } });
      notify(next ? `"${c.name}" is live again.` : `"${c.name}" and its services are deactivated.`, "success");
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
            <FolderTree className="h-5 w-5 text-brand-700" /> Master services
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {activeCount} live · {offCount} deactivated — these power the home page categories and every booking.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Add master service
        </Button>
      </div>

      <div className="mb-3 mt-4 flex justify-end">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search master services…"
            className="w-full pl-9 sm:w-64"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-brand-900/8 bg-white shadow-soft">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-brand-50 text-xs font-bold uppercase tracking-wide text-brand-700">
            <tr>
              <th className="px-4 py-3">Master service</th>
              <th className="px-4 py-3">Tagline</th>
              <th className="px-4 py-3 text-center">Services</th>
              <th className="px-4 py-3 text-center">Sort</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-900/5">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                  No master services match this search.
                </td>
              </tr>
            ) : (
              slice(filtered).map((c) => {
                const Icon = CATEGORY_ICONS[c.icon ?? ""] || DEFAULT_ICON;
                const tint = c.color ?? "#0f766e";
                return (
                  <tr
                    key={c.id}
                    className={`transition-colors ${c.active ? "hover:bg-brand-50/50" : "bg-slate-50/60"}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                          style={{ backgroundColor: `${tint}1a`, color: tint }}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div>
                          <p
                            className={`font-semibold ${c.active ? "text-brand-950" : "text-slate-400 line-through decoration-slate-300"}`}
                          >
                            {c.name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {c.slug}
                            {c.name_marathi ? ` · ${c.name_marathi}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-3 text-slate-500">{c.tagline || "—"}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex items-center gap-1 font-bold text-brand-800">
                        <Layers className="h-3.5 w-3.5 text-brand-600" /> {c.service_count}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600">{c.sort_order}</td>
                    <td className="px-4 py-3">
                      {c.active ? (
                        <Badge className="bg-emerald-100 text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Live
                        </Badge>
                      ) : (
                        <Badge className="bg-slate-200 text-slate-500">Deactivated</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => openEdit(c)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button size="sm" variant="ghost" loading={busyId === c.id} onClick={() => setActiveTarget(c)}>
                          {c.active ? "Deactivate" : "Activate"}
                        </Button>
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
                {editing === "new" ? "Add a master service" : `Edit ${editing.name}`}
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
                <Field label="Name">
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Solar Panel Service"
                  />
                </Field>
                <Field label="Name in Marathi (optional)">
                  <Input
                    value={form.nameMarathi}
                    onChange={(e) => setForm({ ...form, nameMarathi: e.target.value })}
                    placeholder="e.g. सोलर पॅनेल सेवा"
                  />
                </Field>
              </div>
              <Field label="Tagline">
                <Input
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                  placeholder="Shown under the name on the home page"
                />
              </Field>
              <Field label="Icon">
                <div className="flex flex-wrap gap-2">
                  {iconKeys.map((key) => {
                    const Icon = CATEGORY_ICONS[key];
                    const active = form.icon === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setForm({ ...form, icon: active ? "" : key })}
                        aria-pressed={active}
                        title={key}
                        className={`flex h-10 w-10 items-center justify-center rounded-xl border-2 transition-all ${
                          active
                            ? "border-brand-600 bg-brand-50 text-brand-700"
                            : "border-brand-900/10 text-slate-500 hover:border-brand-400 hover:text-brand-700"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </button>
                    );
                  })}
                </div>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Colour (hex)">
                  <Input
                    value={form.color}
                    onChange={(e) => setForm({ ...form, color: e.target.value })}
                    placeholder="#0e7490"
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
              <Field label="Search keywords" hint="Extra words customers might type, e.g. “switchboard wiring geyser”">
                <Textarea
                  value={form.keywords}
                  onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                  placeholder="Comma or space separated"
                />
              </Field>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button loading={saving} onClick={submit}>
                {editing === "new" ? (
                  <>
                    <Plus className="h-4 w-4" /> Add master service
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
        title={activeTarget?.active ? "Deactivate this master service?" : "Reactivate this master service?"}
        message={
          activeTarget?.active
            ? `"${activeTarget.name}" disappears from the catalog, and its ${activeTarget.service_count} active service${activeTarget.service_count === 1 ? "" : "s"} ${activeTarget.service_count === 1 ? "is" : "are"} also taken off. Existing bookings keep their snapshots — nothing breaks.`
            : `"${activeTarget?.name ?? ""}" rejoins the home page and service listings. Its services stay exactly as they are.`
        }
        confirmLabel={activeTarget?.active ? "Deactivate" : "Activate"}
        loading={busyId === activeTarget?.id}
        onConfirm={() => activeTarget && toggleActive(activeTarget)}
        onCancel={() => setActiveTarget(null)}
      />
    </div>
  );
}
