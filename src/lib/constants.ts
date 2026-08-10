import {
  Bell,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  Hammer,
  Flower2,
  Paintbrush,
  Bug,
  PlayCircle,
  Refrigerator,
  Scissors,
  Snowflake,
  Sparkles,
  Star,
  Wrench,
  Zap,
} from "lucide-react";

export const BRAND = "ruralClap";
export const CITY = "Nashik";
export const CITY_TAGLINE = "Nashik ki home services app";

export const CATEGORY_ICONS: Record<string, typeof Star> = {
  scissors: Scissors,
  sparkles: Sparkles,
  wrench: Wrench,
  zap: Zap,
  snowflake: Snowflake,
  refrigerator: Refrigerator,
  bug: Bug,
  paintbrush: Paintbrush,
  hammer: Hammer,
  flower: Flower2,
};

export const DEFAULT_ICON = Star;

export const BOOKING_STATUSES: Record<string, { label: string; className: string }> = {
  confirmed: { label: "Confirmed", className: "bg-emerald-100 text-emerald-800" },
  in_progress: { label: "In Progress", className: "bg-amber-100 text-amber-800" },
  completed: { label: "Completed", className: "bg-sky-100 text-sky-800" },
  cancelled: { label: "Cancelled", className: "bg-slate-200 text-slate-600" },
};

/** Payout lifecycle — shared by the pro earnings list and the admin payouts console. */
export const PAYOUT_STATUSES: Record<string, { label: string; className: string }> = {
  requested: { label: "Requested", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", className: "bg-sky-100 text-sky-800" },
  paid: { label: "Paid", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-rose-100 text-rose-800" },
};

/** Online payment lifecycle — used by the admin bookings console. */
export const PAYMENT_STATUSES: Record<string, { label: string; className: string }> = {
  paid: { label: "Paid", className: "bg-emerald-100 text-emerald-800" },
  pending: { label: "Pending", className: "bg-amber-100 text-amber-800" },
  failed: { label: "Failed", className: "bg-rose-100 text-rose-800" },
  refunded: { label: "Refunded", className: "bg-slate-200 text-slate-600" },
};

export const TRUST_POINTS = [
  {
    title: "Verified professionals",
    desc: "Background-checked, trained and rated partners from your locality.",
  },
  {
    title: "Fixed, transparent pricing",
    desc: "Upfront rates in ₹. No haggling, no hidden charges — ever.",
  },
  {
    title: "30-day service warranty",
    desc: "Repairs and services backed by our warranty promise.",
  },
  {
    title: "Fully insured visits",
    desc: "Every professional visit is covered under partner insurance.",
  },
];

/** In-app notification feed: event → icon + colour treatment (shared by navbar + page). */
export const NOTIFICATION_ICONS: Record<string, { icon: typeof Bell; tone: string }> = {
  "booking-confirmed": { icon: CalendarCheck, tone: "bg-brand-100 text-brand-700" },
  "new-job-assigned": { icon: Briefcase, tone: "bg-amber-100 text-amber-700" },
  "job-started": { icon: PlayCircle, tone: "bg-sky-100 text-sky-700" },
  "job-completed": { icon: CheckCircle2, tone: "bg-emerald-100 text-emerald-700" },
  "payment-receipt": { icon: CreditCard, tone: "bg-violet-100 text-violet-700" },
};
export const NOTIFICATION_FALLBACK = { icon: Bell, tone: "bg-slate-100 text-slate-600" };
