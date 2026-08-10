import { useState } from "react";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { Badge, Input, Modal } from "../../components/ui";
import { PAYMENT_STATUSES } from "../../lib/constants";

/* ---------- shared bits for the admin console sections ---------- */

export const PAGE_SIZE = 10;
export const COMMISSION_PAGE_SIZE = 15;

export function PaymentBadge({ status, method }: { status?: string; method?: string }) {
  if (method === "cod" || method === "upi") {
    return <Badge className="bg-slate-100 text-slate-500">Pay after service</Badge>;
  }
  const st = PAYMENT_STATUSES[status || "pending"] || PAYMENT_STATUSES.pending;
  return <Badge className={st.className}>{st.label}</Badge>;
}

export type PayFilter = "all" | "paid" | "refunded" | "pay_after" | "pending";

export function matchesPay(b: { payment_method?: string; payment_status?: string }, f: PayFilter): boolean {
  if (f === "all") return true;
  if (f === "pay_after") return b.payment_method === "cod" || b.payment_method === "upi";
  if (f === "paid") return b.payment_method === "card" && b.payment_status === "paid";
  if (f === "refunded") return b.payment_status === "refunded";
  return b.payment_method === "card" && b.payment_status === "pending";
}

/* ---------- shared CRUD-page building blocks ---------- */

// Shared admin table shell: the bordered card, the responsive-width <table>
// element and the styled header row. Pass the <th> cells in `head`, the
// <tbody> in `children`, and an optional <Pagination> (or null) in `footer`.
export function TableShell({
  minWidth = 820,
  head,
  children,
  footer,
}: {
  minWidth?: number;
  head: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-brand-900/8 bg-white shadow-soft">
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        <thead className="bg-brand-50 text-xs font-bold uppercase tracking-wide text-brand-700">
          <tr>{head}</tr>
        </thead>
        {children}
      </table>
      {footer}
    </div>
  );
}

// Search box with the magnifier icon, used by every admin list page.
export function SearchInput({
  value,
  onChange,
  placeholder,
  className = "w-full pl-9 sm:w-64",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={className} />
    </div>
  );
}

// Shared add/edit modal shell: overlay, card, title row with close button and
// a right-aligned footer — implemented on top of the generic Modal so every
// dialog in the app shares one overlay/close/escape behaviour. The form fields
// go in `children`.
export function EditorDialog({
  title,
  onClose,
  footer,
  children,
  maxWidth = "max-w-lg",
}: {
  title: string;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
  maxWidth?: string;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={<h3 className="text-lg font-extrabold text-brand-950">{title}</h3>}
      footer={footer}
      maxWidth={maxWidth}
    >
      {children}
    </Modal>
  );
}

// Standard list-CRUD editor state: open-new / open-edit / dirty form / saving
// flag / submit. `save` runs validation, the API call and the success toast,
// returning false to keep the dialog open (validation failed).
export function useCrudEditor<T, F>(opts: {
  emptyForm: F;
  toForm: (item: T) => F;
  save: (form: F, editing: T | "new") => Promise<boolean | void>;
  onSaved: () => void;
  notify: (msg: string, kind?: "success" | "info" | "error") => void;
}) {
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const [form, setForm] = useState<F>(opts.emptyForm);
  const [saving, setSaving] = useState(false);

  const openNew = () => {
    setForm(opts.emptyForm);
    setEditing("new");
  };
  const openEdit = (item: T) => {
    setForm(opts.toForm(item));
    setEditing(item);
  };
  const submit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const close = await opts.save(form, editing);
      if (close !== false) {
        setEditing(null);
        opts.onSaved();
      }
    } catch (e) {
      opts.notify((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return { editing, form, saving, setForm, setEditing, openNew, openEdit, submit };
}

// The editor state as consumed by the extracted dialog components — lets a
// page hand its useCrudEditor result straight to a <ServiceEditor/> etc.
export type CrudEditorState<T, F> = ReturnType<typeof useCrudEditor<T, F>>;
