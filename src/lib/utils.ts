export function formatINR(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

/** Formats a rating to one decimal, tolerating null / string NUMERIC values. */
export function fmtRating(n: number | string | null | undefined, digits = 1): string {
  const v = Number(n ?? 0);
  return Number.isFinite(v) ? v.toFixed(digits) : "0.0";
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export type DayOption = {
  iso: string;
  label: string;
  weekday: string;
  isToday: boolean;
};

export function localISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function nextDays(count = 7): DayOption[] {
  const out: DayOption[] = [];
  const today = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    out.push({
      iso: localISODate(d),
      label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      weekday: i === 0 ? "Today" : d.toLocaleDateString("en-IN", { weekday: "short" }),
      isToday: i === 0,
    });
  }
  return out;
}

export const TIME_SLOTS = [
  "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30",
  "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00", "19:30",
];

export function slotDisabled(iso: string, slot: string): boolean {
  if (iso !== localISODate(new Date())) return false;
  const now = new Date();
  const [h, m] = slot.split(":").map(Number);
  const slotTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h!, m!);
  return slotTime.getTime() <= now.getTime();
}

export function formatSlotDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
