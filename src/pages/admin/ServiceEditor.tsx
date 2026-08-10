import { Plus } from "lucide-react";
import type { AdminCategory, AdminService } from "../../lib/types";
import { Button, Field, Input, Select, Textarea } from "../../components/ui";
import { EditorDialog, type CrudEditorState } from "./shared";

/* ---------- service add/edit dialog ---------- */

export type ServiceForm = {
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

export const EMPTY_SERVICE_FORM: ServiceForm = {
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

export function ServiceEditor({
  editor,
  cats,
}: {
  editor: CrudEditorState<AdminService, ServiceForm>;
  cats: AdminCategory[];
}) {
  const { editing, form, saving, setForm, submit, setEditing } = editor;
  // The page only mounts this dialog while an editor target exists.
  if (!editing) return null;
  const close = () => setEditing(null);

  return (
    <EditorDialog
      title={editing === "new" ? "Add a service" : `Edit ${editing.name}`}
      onClose={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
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
        </>
      }
    >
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
    </EditorDialog>
  );
}
