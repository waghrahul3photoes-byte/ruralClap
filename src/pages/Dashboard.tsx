import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck, CalendarClock, CheckCircle2, IndianRupee, Wrench } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import type { Booking } from "../lib/types";
import { formatINR, formatSlotDate, timeAgo } from "../lib/utils";
import { Button, EmptyState, Spinner } from "../components/ui";
import { PageHeader, StatCard, StatusBadge } from "./dashboard-shared";
import ProDashboard from "./pro/ProDashboard";
import AdminDashboard from "./admin/AdminDashboard";

/* ---------- customer overview ---------- */

function CustomerOverview() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<Booking[]>("/bookings")
      .then(setBookings)
      .catch((e) => console.error("Failed to load dashboard bookings:", e))
      .finally(() => setLoading(false));
  }, []);

  const active = bookings.filter((b) => b.status === "confirmed" || b.status === "in_progress");
  const completed = bookings.filter((b) => b.status === "completed");

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="My dashboard"
        title={`Namaskar, ${user?.name.split(" ")[0] ?? "friend"}!`}
        desc="Your home services at a glance — book, track and rebook in seconds."
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          icon={<CalendarCheck className="h-5 w-5" />}
          label="Total bookings"
          value={String(bookings.length)}
          tint="bg-brand-100 text-brand-800"
        />
        <StatCard
          icon={<CalendarClock className="h-5 w-5" />}
          label="Active"
          value={String(active.length)}
          tint="bg-amber-100 text-amber-700"
        />
        <StatCard
          icon={<CheckCircle2 className="h-5 w-5" />}
          label="Completed"
          value={String(completed.length)}
          tint="bg-emerald-100 text-emerald-700"
        />
        <StatCard
          icon={<IndianRupee className="h-5 w-5" />}
          label="Total spent"
          value={formatINR(completed.reduce((s, b) => s + b.total_price, 0))}
          tint="bg-sky-100 text-sky-700"
        />
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
          <CalendarCheck className="h-5 w-5 text-brand-700" /> Recent bookings
        </h2>
        <Button to="/services" size="sm">
          Book a service <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      {loading ? (
        <Spinner />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-10 w-10" />}
          title="No bookings yet"
          desc="Book your first home service — verified pros arrive at your door."
        />
      ) : (
        <div className="mt-4 space-y-3">
          {bookings.slice(0, 3).map((b) => (
            <Link
              key={b.id}
              to="/bookings"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-800 text-amber-300">
                  <Wrench className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-brand-950">{b.service_name}</p>
                  <p className="text-xs text-slate-500">
                    {formatSlotDate(b.slot_date)} · {b.slot_time} · {timeAgo(b.created_at)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-extrabold text-brand-800">{formatINR(b.total_price)}</span>
                <StatusBadge status={b.status} />
              </div>
            </Link>
          ))}
          {bookings.length > 3 ? (
            <div className="flex justify-center">
              <Button to="/bookings" variant="outline" size="sm">
                View all {bookings.length} bookings <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ---------- entry ---------- */

export default function Dashboard() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === "professional") return <ProDashboard />;
  if (user.role === "admin") return <AdminDashboard />;
  return <CustomerOverview />;
}
