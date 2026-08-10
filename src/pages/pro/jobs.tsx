import { useEffect, useState } from "react";
import { CalendarCheck, CheckCircle2, MapPin, Phone, UserRound } from "lucide-react";
import type { ProJob } from "../../lib/types";
import { formatINR, formatSlotDate } from "../../lib/utils";
import { Button, EmptyState, FilterPills } from "../../components/ui";
import { StatusBadge } from "../dashboard-shared";

/* ---------- pro jobs ---------- */

const bucketFor = (status: string) =>
  status === "confirmed"
    ? "open"
    : status === "in_progress"
      ? "in_progress"
      : status === "completed"
        ? "completed"
        : status === "cancelled"
          ? "cancelled"
          : "all";

export default function ProJobs({
  jobs,
  busyId,
  onStatus,
  focusId = null,
  onFocusDismiss,
}: {
  jobs: ProJob[];
  busyId: number | null;
  onStatus: (job: ProJob, status: "in_progress" | "completed") => void;
  /** When set, the matching job is highlighted, its filter auto-selected and it's scrolled into view. */
  focusId?: number | null;
  onFocusDismiss?: () => void;
}) {
  const [filter, setFilter] = useState<string>("open");
  const statuses = ["open", "in_progress", "completed", "cancelled", "all"] as const;
  const filtered = jobs.filter((j) => {
    if (filter === "open") return j.status === "confirmed";
    if (filter === "all") return true;
    return j.status === filter;
  });

  // Jumping in from a notification: pick the right status bucket for that job,
  // then scroll to it once the filtered list has re-rendered.
  useEffect(() => {
    if (focusId == null) return;
    const job = jobs.find((j) => j.id === focusId);
    if (job) setFilter(bucketFor(job.status));
    requestAnimationFrame(() => {
      document.getElementById(`pro-job-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, [focusId, jobs]);

  return (
    <div className="rounded-2xl border border-brand-900/8 bg-white shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-900/5 p-5">
        <div>
          <h2 className="text-lg font-extrabold text-brand-950">Job queue</h2>
          <p className="text-xs text-slate-500">
            {filtered.length} job{filtered.length === 1 ? "" : "s"} · start and complete visits from here
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <FilterPills
            value={filter}
            onChange={(s) => {
              setFilter(s);
              onFocusDismiss?.();
            }}
            options={statuses.map((s) => ({ id: s, label: s }))}
            className="capitalize"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-10 w-10" />}
          title="Nothing here"
          desc="No jobs match this filter right now."
        />
      ) : (
        <div className="divide-y divide-brand-900/5">
          {filtered.map((job) => (
            <div
              key={job.id}
              id={`pro-job-${job.id}`}
              className={`flex flex-wrap items-start justify-between gap-4 p-5 transition-colors ${
                job.id === focusId ? "bg-brand-50/70 ring-2 ring-inset ring-brand-500/50" : "hover:bg-brand-50/40"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[15px] font-bold text-brand-950">{job.service_name}</p>
                  <StatusBadge status={job.status} />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {job.booking_code} · {formatSlotDate(job.slot_date)} · {job.slot_time}
                  {job.duration_minutes ? ` · ~${job.duration_minutes} min` : ""}
                </p>
                <div className="mt-2.5 grid gap-1.5 text-sm text-slate-600 sm:grid-cols-2">
                  <p className="flex items-center gap-2">
                    <UserRound className="h-4 w-4 shrink-0 text-brand-600" />
                    <span className="truncate font-semibold text-brand-950">{job.customer_name}</span>
                    {job.customer_phone ? (
                      <a
                        href={`tel:${job.customer_phone}`}
                        className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline"
                      >
                        <Phone className="h-3 w-3" /> {job.customer_phone}
                      </a>
                    ) : null}
                  </p>
                  <p className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-brand-600" />
                    <span className="truncate">
                      {job.address}
                      {job.locality ? `, ${job.locality}` : ""}
                    </span>
                  </p>
                </div>
                {job.notes ? (
                  <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <span className="font-bold">Note:</span> {job.notes}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <span className="text-base font-extrabold text-brand-800">{formatINR(job.total_price)}</span>
                <div className="flex gap-2">
                  {job.status === "confirmed" ? (
                    <Button size="sm" loading={busyId === job.id} onClick={() => onStatus(job, "in_progress")}>
                      Start job
                    </Button>
                  ) : null}
                  {job.status === "in_progress" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === job.id}
                      onClick={() => onStatus(job, "completed")}
                    >
                      <CheckCircle2 className="h-4 w-4" /> Mark completed
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
