import { ArrowRight, Bell, CalendarCheck, CalendarClock, IndianRupee, Star, Wallet, Wrench } from "lucide-react";
import type { ProJob, ProNotification, ProStats } from "../../lib/types";
import { fmtRating, formatINR, formatSlotDate, timeAgo } from "../../lib/utils";
import { Button, EmptyState } from "../../components/ui";
import { StatCard } from "../dashboard-shared";

/* ---------- pro overview ---------- */

export default function ProOverview({
  stats,
  jobs,
  notifications,
  activeJobs,
  nextJob,
  onGoJobs,
  onGoEarnings,
  onGoReviews,
}: {
  stats: ProStats;
  jobs: ProJob[];
  notifications: ProNotification[];
  activeJobs: ProJob[];
  nextJob?: ProJob;
  onGoJobs: () => void;
  onGoEarnings: () => void;
  onGoReviews: () => void;
}) {
  const { profile } = stats;
  const notifIcon = (t: string) =>
    t === "job" ? (
      <CalendarCheck className="h-4 w-4" />
    ) : t === "earnings" ? (
      <IndianRupee className="h-4 w-4" />
    ) : (
      <Bell className="h-4 w-4" />
    );

  return (
    <>
      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={<Wallet className="h-5 w-5" />}
          label="Available balance"
          value={formatINR(stats.available_balance)}
          tint="bg-emerald-100 text-emerald-700"
        />
        <StatCard
          icon={<IndianRupee className="h-5 w-5" />}
          label="Lifetime earnings"
          value={formatINR(stats.earnings)}
          tint="bg-sky-100 text-sky-700"
        />
        <StatCard
          icon={<Star className="h-5 w-5" />}
          label="Avg. rating"
          value={`${fmtRating(profile.rating)}★`}
          tint="bg-amber-100 text-amber-700"
        />
        <StatCard
          icon={<CalendarClock className="h-5 w-5" />}
          label="Open jobs"
          value={String(activeJobs.length)}
          tint="bg-brand-100 text-brand-800"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Next up */}
        <div className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft xl:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
              <CalendarCheck className="h-5 w-5 text-brand-700" /> Next up
            </h2>
            <button
              onClick={onGoJobs}
              className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 transition-colors hover:text-brand-900"
            >
              All jobs <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {nextJob ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-brand-800 to-brand-950 p-5 text-white">
              <div className="flex items-center gap-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 text-amber-400">
                  <Wrench className="h-6 w-6" />
                </span>
                <div>
                  <p className="text-base font-extrabold">{nextJob.service_name}</p>
                  <p className="mt-0.5 text-xs text-brand-100/90">
                    {formatSlotDate(nextJob.slot_date)} · {nextJob.slot_time} · {nextJob.locality ?? "Nashik"}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-amber-300">{formatINR(nextJob.total_price)}</p>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={onGoJobs}>
                View job
              </Button>
            </div>
          ) : (
            <EmptyState
              icon={<CalendarCheck className="h-10 w-10" />}
              title="All clear"
              desc="No upcoming jobs right now. New bookings appear here instantly."
            />
          )}

          {/* Recent activity */}
          <div className="mt-6 border-t border-brand-900/5 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">Recent activity</h3>
            <div className="mt-2 space-y-2">
              {notifications.slice(0, 3).map((n) => (
                <div key={n.id} className="flex items-start gap-3 text-sm">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    {notifIcon(n.type)}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-brand-950">{n.title}</p>
                    <p className="truncate text-xs text-slate-500">{n.body}</p>
                    <p className="text-[11px] text-slate-400">{timeAgo(n.time)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right rail */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
              <Wallet className="h-4 w-4 text-brand-600" /> This month
            </h3>
            <p className="mt-3 text-2xl font-extrabold text-brand-950">{formatINR(stats.this_month)}</p>
            <p className="text-xs text-slate-500">{stats.completed} jobs completed all-time</p>
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Withdrawn</span>
                <span className="font-bold text-slate-700">{formatINR(stats.withdrawn)}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Pending withdrawal</span>
                <span className="font-bold text-amber-600">{formatINR(stats.pending_withdrawals)}</span>
              </div>
            </div>
            <Button variant="outline" size="sm" className="mt-4 w-full" onClick={onGoEarnings}>
              Earnings & withdrawals
            </Button>
          </div>

          <div className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
              <Star className="h-4 w-4 text-amber-500" /> Recent reviews
            </h3>
            {jobs.length > 0 ? (
              <button onClick={onGoReviews} className="mt-3 w-full text-left">
                <p className="text-2xl font-extrabold text-brand-950">
                  {fmtRating(profile.rating)}
                  <span className="text-sm font-bold text-slate-400"> / 5</span>
                </p>
                <p className="text-xs text-slate-500">{profile.reviews_count} ratings</p>
              </button>
            ) : (
              <p className="mt-3 text-xs text-slate-400">No reviews yet — finish jobs to earn them.</p>
            )}
            <Button variant="outline" size="sm" className="mt-4 w-full" onClick={onGoReviews}>
              View all reviews
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
