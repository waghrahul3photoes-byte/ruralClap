import { Plus } from "lucide-react";
import type { PromoCode } from "../../lib/types";
import { Button, Field, Input, Select } from "../../components/ui";
import { EditorDialog, type CrudEditorState } from "./shared";

/* ---------- promo code add/edit dialog ---------- */

export type PromoForm = {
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

export const EMPTY_PROMO_FORM: PromoForm = {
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

export function PromoEditor({ editor }: { editor: CrudEditorState<PromoCode, PromoForm> }) {
  const { editing, form, saving, setForm, submit, setEditing } = editor;
  // The page only mounts this dialog while an editor target exists.
  if (!editing) return null;
  const close = () => setEditing(null);

  return (
    <EditorDialog
      title={editing === "new" ? "New promo code" : `Edit ${editing.code}`}
      onClose={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {editing === "new" ? (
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
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="e.g. RC10"
              className="font-mono font-bold uppercase"
            />
          </Field>
          <Field label="Discount type">
            <Select
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value as "percent" | "flat" })}
            >
              <option value="percent">Percentage (%)</option>
              <option value="flat">Flat amount (₹)</option>
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={form.kind === "flat" ? "Discount amount (₹)" : "Discount percent"}>
            <Input
              type="number"
              min={1}
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
              placeholder={form.kind === "flat" ? "e.g. 100" : "e.g. 10"}
            />
          </Field>
          <Field label="Minimum booking value (₹)">
            <Input
              type="number"
              min={0}
              value={form.minBookingValue}
              onChange={(e) => setForm({ ...form, minBookingValue: e.target.value })}
              placeholder="0 = no minimum"
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Max discount (₹, optional)" hint="Cap for percentage codes">
            <Input
              type="number"
              min={1}
              value={form.maxDiscount}
              onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })}
              placeholder="Leave empty for none"
            />
          </Field>
          <Field label="Total usage limit (optional)">
            <Input
              type="number"
              min={1}
              value={form.usageLimit}
              onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
              placeholder="Leave empty for unlimited"
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valid from (optional)">
            <Input
              type="date"
              value={form.validFrom}
              onChange={(e) => setForm({ ...form, validFrom: e.target.value })}
            />
          </Field>
          <Field label="Valid until (optional)">
            <Input
              type="date"
              value={form.validUntil}
              onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Uses per customer">
          <Input
            type="number"
            min={1}
            value={form.perUserLimit}
            onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })}
          />
        </Field>
        <p className="rounded-xl bg-brand-50 p-3 text-xs leading-relaxed text-slate-500">
          Customers type the code on the booking confirm step and the discount is applied instantly. Each booking
          snapshots the code, discount and original price, so historical records never change.
        </p>
      </div>
    </EditorDialog>
  );
}
