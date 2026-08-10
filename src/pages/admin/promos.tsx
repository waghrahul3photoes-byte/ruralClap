import { useMemo, useState } from "react";
import { Pencil, Plus, Ticket, Trash2 } from "lucide-react";
import type { PromoCode } from "../../lib/types";
import { api } from "../../lib/api";
import { Badge, Button, ConfirmDialog, Field, Input, Select } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { Pagination, usePaged } from "../dashboard-shared";
import { EditorDialog, PAGE_SIZE, SearchInput, TableShell, useCrudEditor } from "./shared";
import { formatINR } from "../../lib/utils";

/* ---------- promo codes management ---------- */

type PromoForm = {
  code: string;
  kind: "percent" | "flat";
  value: string;
  minBookingValue: string;
  maxDiscount: string;
  validFrom: string;
  validUntil: string;
  usageLimit: string;
  perUserLimit: string;
};

const EMPTY_FORM: PromoForm = {
  code: "",
  kind: "percent",
  value: "",
  minBookingValue: "0",
  maxDiscount: "",
  validFrom: "",
  validUntil: "",
  usageLimit: "",
  perUserLimit: "1",
};

const fmtDate = (v: string | null) => (v ? String(v).slice(0, 10) : "");

export default function AdminPromos({ promos, onMutated }: { promos: PromoCode[]; onMutated: () => void }) {
  const { notify } = useToast();
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [activeTarget, setActiveTarget] = useState<PromoCode | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PromoCode | null>(null);

  const editor = useCrudEditor<PromoCode, PromoForm>({
    emptyForm: EMPTY_FORM,
    toForm: (p) => ({
      code: p.code,
      kind: p.kind,
      value: String(p.value),
      minBookingValue: String(p.min_booking_value ?? 0),
      maxDiscount: p.max_discount != null ? String(p.max_discount) : "",
      validFrom: fmtDate(p.valid_from),
      validUntil: fmtDate(p.valid_until),
      usageLimit: p.usage_limit != null ? String(p.usage_limit) : "",
      perUserLimit: String(p.per_user_limit),
    }),
    save: async (f, editing) => {
      const code = f.code.trim().toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(code)) {
        notify("Code must be 2–32 characters: uppercase letters, numbers, - or _.", "info");
        return false;
      }
      const value = Number(f.value);
      if (!Number.isFinite(value) || value <= 0) {
        notify("Discount value must be greater than 0.", "info");
        return false;
      }
      const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));
      const body = {
        code,
        kind: f.kind,
        value,
        minBookingValue: Number(f.minBookingValue) || 0,
        maxDiscount: numOrNull(f.maxDiscount),
        validFrom: f.validFrom || null,
        validUntil: f.validUntil || null,
        usageLimit: numOrNull(f.usageLimit),
        perUserLimit: Number(f.perUserLimit) || 1,
      };
      if (editing === "new") {
        await api(`/admin/promos`, { method: "POST", body });
        notify(`Promo code ${code} is live.`, "success");
      } else {
        await api(`/admin/promos/${editing.id}`, { method: "PUT", body });
        notify(`Promo code ${code} updated.`, "success");
      }
    },
    onSaved: onMutated,
    notify,
  });

  const toggleActive = async (p: PromoCode) => {
    const next = !p.active;
    setBusyId(p.id);
    try {
      await api(`/admin/promos/${p.id}/active`, { method: "POST", body: { active: next } });
      notify(next ? `"${p.code}" is accepting redemptions again.` : `"${p.code}" is deactivated.`, "success");
      onMutated();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const removePromo = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await api(`/admin/promos/${deleteTarget.id}`, { method: "DELETE" });
      notify(`Promo code ${deleteTarget.code} deleted.`, "success");
      setDeleteTarget(null);
      onMutated();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const discountLabel = (p: PromoCode) => (p.kind === "flat" ? formatINR(p.value) : `${p.value}% off`);

  const query = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      promos.filter((p) => {
        if (query && !`${p.code} ${p.kind}`.toLowerCase().includes(query)) return false;
        return true;
      }),
    [promos, query]
  );
  const { page, pageCount, go, slice } = usePaged(filtered.length, PAGE_SIZE);
  const activeCount = promos.filter((p) => p.active).length;
  const offCount = promos.length - activeCount;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
            <Ticket className="h-5 w-5 text-brand-700" /> Promo codes
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {activeCount} live · {offCount} deactivated — customers apply these at checkout for instant discounts.
          </p>
        </div>
        <Button onClick={editor.openNew}>
          <Plus className="h-4 w-4" /> New promo code
        </Button>
      </div>

      <div className="mb-3 mt-4 flex justify-end">
        <SearchInput value={q} onChange={setQ} placeholder="Search codes…" />
      </div>

      <TableShell
        minWidth={820}
        head={
          <>
            <th className="px-4 py-3">Code</th>
            <th className="px-4 py-3">Discount</th>
            <th className="px-4 py-3">Min booking</th>
            <th className="px-4 py-3">Valid</th>
            <th className="px-4 py-3 text-center">Used / limit</th>
            <th className="px-4 py-3 text-center">Per user</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </>
        }
      >
        <tbody className="divide-y divide-brand-900/5">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                  No promo codes match this search.
                </td>
              </tr>
            ) : (
              slice(filtered).map((p) => (
                <tr key={p.id} className={`transition-colors ${p.active ? "hover:bg-brand-50/50" : "bg-slate-50/60"}`}>
                  <td className="px-4 py-3">
                    <span className="rounded-lg bg-brand-900/5 px-2 py-1 font-mono text-xs font-extrabold text-brand-800">
                      {p.code}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-brand-950">
                    {discountLabel(p)}
                    {p.max_discount != null ? (
                      <span className="ml-1.5 text-xs font-normal text-slate-400">
                        (max {formatINR(p.max_discount)})
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {p.min_booking_value > 0 ? (
                      formatINR(p.min_booking_value)
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {p.valid_from || p.valid_until ? (
                      <>
                        {p.valid_from ? fmtDate(p.valid_from) : "∞"} → {p.valid_until ? fmtDate(p.valid_until) : "∞"}
                      </>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="font-mono text-xs font-bold text-brand-950">
                      {p.used_count}
                      <span className="text-slate-400"> / {p.usage_limit ?? "∞"}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center text-slate-600">{p.per_user_limit}</td>
                  <td className="px-4 py-3">
                    {p.active ? (
                      <Badge className="bg-emerald-100 text-emerald-700">Live</Badge>
                    ) : (
                      <Badge className="bg-slate-200 text-slate-500">Off</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => editor.openEdit(p)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" loading={busyId === p.id} onClick={() => setActiveTarget(p)}>
                        {p.active ? "Deactivate" : "Activate"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 hover:bg-rose-50"
                        onClick={() => setDeleteTarget(p)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        footer={
          filtered.length > 0 ? (
            <Pagination page={page} pageCount={pageCount} total={filtered.length} pageSize={PAGE_SIZE} onPage={go} />
          ) : null
        }
      </TableShell>

      {/* Add / edit modal */}
      {editor.editing ? (
        <EditorDialog
          title={editor.editing === "new" ? "New promo code" : `Edit ${editor.editing.code}`}
          onClose={() => editor.setEditing(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => editor.setEditing(null)}>
                Cancel
              </Button>
              <Button loading={editor.saving} onClick={editor.submit}>
                {editor.editing === "new" ? (
                  <>
                    <Plus className="h-4 w-4" /> Create code
                  </>
                ) : (
                  "Save changes"
                )}
              </Button>
            </>
          }
        >
          <div className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Code" hint="Uppercase letters, numbers, - or _">
                <Input
                  value={editor.form.code}
                  onChange={(e) => editor.setForm({ ...editor.form, code: e.target.value.toUpperCase() })}
                  placeholder="e.g. RC10"
                  className="font-mono font-bold uppercase"
                />
              </Field>
              <Field label="Discount type">
                <Select
                  value={editor.form.kind}
                  onChange={(e) => editor.setForm({ ...editor.form, kind: e.target.value as "percent" | "flat" })}
                >
                  <option value="percent">Percentage (%)</option>
                  <option value="flat">Flat amount (₹)</option>
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={editor.form.kind === "flat" ? "Discount amount (₹)" : "Discount percent"}>
                <Input
                  type="number"
                  min={1}
                  value={editor.form.value}
                  onChange={(e) => editor.setForm({ ...editor.form, value: e.target.value })}
                  placeholder={editor.form.kind === "flat" ? "e.g. 100" : "e.g. 10"}
                />
              </Field>
              <Field label="Minimum booking value (₹)">
                <Input
                  type="number"
                  min={0}
                  value={editor.form.minBookingValue}
                  onChange={(e) => editor.setForm({ ...editor.form, minBookingValue: e.target.value })}
                  placeholder="0 = no minimum"
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Max discount (₹, optional)" hint="Cap for percentage codes">
                <Input
                  type="number"
                  min={1}
                  value={editor.form.maxDiscount}
                  onChange={(e) => editor.setForm({ ...editor.form, maxDiscount: e.target.value })}
                  placeholder="Leave empty for none"
                />
              </Field>
              <Field label="Total usage limit (optional)">
                <Input
                  type="number"
                  min={1}
                  value={editor.form.usageLimit}
                  onChange={(e) => editor.setForm({ ...editor.form, usageLimit: e.target.value })}
                  placeholder="Leave empty for unlimited"
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Valid from (optional)">
                <Input
                  type="date"
                  value={editor.form.validFrom}
                  onChange={(e) => editor.setForm({ ...editor.form, validFrom: e.target.value })}
                />
              </Field>
              <Field label="Valid until (optional)">
                <Input
                  type="date"
                  value={editor.form.validUntil}
                  onChange={(e) => editor.setForm({ ...editor.form, validUntil: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Uses per customer">
              <Input
                type="number"
                min={1}
                value={editor.form.perUserLimit}
                onChange={(e) => editor.setForm({ ...editor.form, perUserLimit: e.target.value })}
              />
            </Field>
            <p className="rounded-xl bg-brand-50 p-3 text-xs leading-relaxed text-slate-500">
              Customers type the code on the booking confirm step and the discount is applied instantly. Each booking
              snapshots the code, discount and original price, so historical records never change.
            </p>
          </div>
        </EditorDialog>
      ) : null}

      {/* Toggle confirmation */}
      <ConfirmDialog
        open={activeTarget !== null}
        title={activeTarget?.active ? "Deactivate this promo code?" : "Reactivate this promo code?"}
        message={
          activeTarget?.active
            ? `"${activeTarget?.code ?? ""}"? Customers will no longer be able to apply it at checkout. Bookings that already used it keep their discount — nothing breaks.`
            : `"${activeTarget?.code ?? ""}" becomes redeemable again at checkout.`
        }
        confirmLabel={activeTarget?.active ? "Deactivate" : "Activate"}
        loading={busyId === activeTarget?.id}
        onConfirm={() => activeTarget && toggleActive(activeTarget)}
        onCancel={() => setActiveTarget(null)}
      />

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this promo code?"
        message={`"${deleteTarget?.code ?? ""}" will be removed permanently. Bookings that already used it keep their stored discount, but the code can never be redeemed again.`}
        confirmLabel="Delete code"
        loading={busyId === deleteTarget?.id}
        onConfirm={removePromo}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
