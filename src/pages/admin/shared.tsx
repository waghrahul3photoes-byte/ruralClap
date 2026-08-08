import { Badge } from "../../components/ui";

/* ---------- shared bits for the admin console sections ---------- */

export const PAGE_SIZE = 10;
export const COMMISSION_PAGE_SIZE = 15;

export const PAYMENT_STATUSES: Record<string, { label: string; className: string }> = {
  paid: { label: "Paid", className: "bg-emerald-100 text-emerald-800" },
  pending: { label: "Pending", className: "bg-amber-100 text-amber-800" },
  failed: { label: "Failed", className: "bg-rose-100 text-rose-800" },
  refunded: { label: "Refunded", className: "bg-slate-200 text-slate-600" },
};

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
