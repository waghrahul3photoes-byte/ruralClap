import {
  Scissors,
  Sparkles,
  Wrench,
  Zap,
  Snowflake,
  Refrigerator,
  Bug,
  Paintbrush,
  Hammer,
  Flower2,
  Star,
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
