import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  BadgeCheck,
  Bell,
  CalendarCheck,
  LayoutDashboard,
  MapPin,
  ShieldAlert,
  Star,
  UserRound,
  Wallet,
  Wrench,
} from "lucide-react";
import { api } from "../../lib/api";
import { useFetch } from "../../lib/useFetch";
import { useAuth } from "../../context/AuthContext";
import type { ProJob, ProNotification, ProPayouts, ProReview, ProStats, ProviderProfile } from "../../lib/types";
import { fmtRating, initials } from "../../lib/utils";
import { Badge, Button, EmptyState, Spinner } from "../../components/ui";
import { useToast } from "../../components/Toast";
import ProOverview from "./overview";
import ProJobs from "./jobs";
import ProServices from "./services";
import ProCoverage from "./coverage";
import ProEarnings from "./earnings";
import ProReviews from "./reviews";
import ProProfile from "./profile";
import ProNotifications from "./notifications";
import { WEEKDAYS } from "./shared";
import type { ProProfileForm } from "./shared";

/* ---------- professional admin panel shell ---------- */

const PRO_TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "jobs", label: "Jobs", icon: CalendarCheck },
  { id: "services", label: "Services", icon: Wrench },
  { id: "coverage", label: "Coverage", icon: MapPin },
  { id: "earnings", label: "Earnings", icon: Wallet },
  { id: "reviews", label: "Reviews", icon: Star },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "profile", label: "Profile", icon: UserRound },
] as const;

type ProTabId = (typeof PRO_TABS)[number]["id"];

export default function ProDashboard() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [tab, setTab] = useState<ProTabId>("overview");
  const [busyId, setBusyId] = useState<number | null>(null);
  // Job card a notification tapped into — highlighted + scrolled to on the Jobs tab.
  const [focusJobId, setFocusJobId] = useState<number | null>(null);
  // Optimistic read overlay for the notification feed — the server is the
  // source of truth; this only flips the current view until the next refetch.
  const [readOverlay, setReadOverlay] = useState<Set<string>>(new Set());

  // Profile form state
  const [profileForm, setProfileForm] = useState<ProProfileForm | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // Five parallel fetches (one per panel endpoint); `load` re-arms them all
  // after any mutation.
  const s = useFetch<ProStats>("/providers/me/stats");
  const j = useFetch<ProJob[]>("/providers/me/bookings");
  const r = useFetch<ProReview[]>("/providers/me/reviews");
  const n = useFetch<ProNotification[]>("/providers/me/notifications");
  const p = useFetch<ProPayouts>("/providers/me/payouts");
  const stats = s.data;
  const jobs = j.data ?? [];
  const reviews = r.data ?? [];
  const notifications = n.data ?? [];
  const payouts = p.data ?? { payouts: [], pendingAmount: 0 };
  const loading = s.loading || j.loading || r.loading || n.loading || p.loading;
  const error = s.error || j.error || r.error || n.error || p.error;

  const load = () => {
    s.refetch();
    j.refetch();
    r.refetch();
    n.refetch();
    p.refetch();
  };

  const isRead = (x: ProNotification) => x.read || readOverlay.has(x.id);
  const displayedNotifications = notifications.map((x) => ({ ...x, read: isRead(x) }));

  // Opening the Notifications tab marks everything currently in the feed as read
  // on the server — persisted, so the badge stays cleared across refreshes.
  useEffect(() => {
    if (tab !== "notifications") return;
    const ids = notifications.map((x) => x.id);
    if (ids.length === 0) return;
    api("/providers/me/notifications/read", { method: "POST" }).catch(() => {});
    setReadOverlay((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Tap a notification → jump to that job's card on the Jobs tab.
  const openJob = (n: ProNotification) => {
    api("/providers/me/notifications/read", { method: "POST" }).catch(() => {});
    setReadOverlay((prev) => new Set(prev).add(n.id));
    setFocusJobId(n.booking_id);
    setTab("jobs");
  };

  const setStatus = async (job: ProJob, status: "in_progress" | "completed") => {
    setBusyId(job.id);
    try {
      await api(`/providers/me/bookings/${job.id}/status`, { method: "POST", body: { status } });
      await load();
      notify(
        status === "completed"
          ? `${job.service_name} marked completed — earnings settled.`
          : `${job.service_name} started.`,
        "success"
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profileForm) return;
    setSavingProfile(true);
    setProfileSaved(false);
    try {
      const res = await api<{ profile: ProviderProfile }>("/providers/me/profile", {
        method: "PUT",
        body: {
          bio: profileForm.bio,
          locality: profileForm.locality,
          phone: profileForm.phone,
          experienceYears: Number(profileForm.experienceYears) || 1,
          proNotes: profileForm.proNotes,
          availability: profileForm.availability,
        },
      });
      await load();
      setProfileForm((f) => ({
        ...f!,
        bio: res.profile.bio ?? "",
        locality: res.profile.locality ?? "",
        phone: res.profile.phone ?? "",
        experienceYears: String(res.profile.experience_years),
        proNotes: res.profile.pro_notes ?? "",
        availability: res.profile.availability ?? WEEKDAYS,
      }));
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 1800);
      notify("Profile saved — customers will see the updated details.", "success");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleAvailability = (d: string) => {
    setProfileForm((f) => {
      if (!f) return f;
      const has = f.availability.includes(d);
      return { ...f, availability: has ? f.availability.filter((x) => x !== d) : [...f.availability, d] };
    });
  };

  const requestPayout = async (amount: number) => {
    if (!Number.isFinite(amount) || amount < 100) {
      notify("Minimum withdrawal is ₹100.", "info");
      return;
    }
    setBusyId(-1);
    try {
      await api("/providers/me/payouts", { method: "POST", body: { amount } });
      await load();
      notify("Withdrawal requested — the Nashik ops team will process it within 24 hours.", "success");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Spinner className="py-28" />;

  if (error || !stats) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          icon={<Wrench className="h-10 w-10" />}
          title="No professional profile yet"
          desc={error || "Link a professional profile to this account, or apply to join the network."}
        />
        <div className="mt-4 flex justify-center">
          <Button to="/become-pro">
            <Wrench className="h-4 w-4" /> Become a Professional
          </Button>
        </div>
      </div>
    );
  }

  const { profile } = stats;
  const unread = displayedNotifications.filter((x) => !x.read).length;
  const activeJobs = jobs.filter((j) => j.status === "confirmed" || j.status === "in_progress");
  const nextJob = [...jobs]
    .filter((j) => j.status === "confirmed" || j.status === "in_progress")
    .sort((a, b) => (a.slot_date + a.slot_time).localeCompare(b.slot_date + b.slot_time))[0];

  const openProfileForm = () => {
    setProfileForm(
      (f) =>
        f ?? {
          bio: profile.bio ?? "",
          locality: profile.locality ?? "",
          phone: profile.phone ?? "",
          experienceYears: String(profile.experience_years),
          proNotes: profile.pro_notes ?? "",
          availability: profile.availability ?? WEEKDAYS,
        }
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Top bar */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-brand-900 text-sm font-extrabold text-white">
            {initials(profile.name)}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-brand-950">{profile.name}</h1>
              {profile.verified ? (
                <Badge className="border border-emerald-200 bg-emerald-100 text-emerald-800">
                  <BadgeCheck className="h-3 w-3" /> Verified partner
                </Badge>
              ) : (
                <Badge className="border border-amber-200 bg-amber-100 text-amber-800">Under review</Badge>
              )}
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              {profile.locality ?? "Nashik"} · ★ {fmtRating(profile.rating)} ·{" "}
              {profile.jobs_done.toLocaleString("en-IN")} jobs done
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full bg-brand-900/5 px-3 py-1.5 text-xs font-semibold text-slate-500 sm:inline-flex">
            {user?.email}
          </span>
          <button
            onClick={() => setTab("notifications")}
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-brand-900/10 bg-white text-brand-900 shadow-soft transition-all hover:bg-brand-50"
            title="Notifications"
          >
            <Bell className="h-5 w-5" />
            {unread > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-extrabold text-white">
                {unread}
              </span>
            ) : null}
          </button>
        </div>
      </div>

      {profile.status === "suspended" ? (
        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-extrabold">Your profile is on hold</p>
            <p className="text-xs text-rose-700">
              New job assignments and withdrawals are paused. Contact the ruralClap Nashik team to resume.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[230px_1fr]">
        {/* Sidebar */}
        <aside className="h-fit rounded-2xl border border-brand-900/8 bg-white p-3 shadow-soft lg:sticky lg:top-24">
          <nav className="flex gap-1 overflow-x-auto lg:flex-col">
            {PRO_TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-bold transition-all ${
                    active
                      ? "bg-brand-800 text-white shadow-soft"
                      : "text-slate-600 hover:bg-brand-900/5 hover:text-brand-950"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                  {t.id === "notifications" && unread > 0 ? (
                    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-extrabold text-brand-950">
                      {unread}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
          <div className="mt-3 hidden rounded-xl bg-brand-50 p-3 lg:block">
            <p className="text-[11px] font-bold uppercase tracking-wide text-brand-700">Quick help</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Start a job to begin the visit. Mark completed once done — earnings settle weekly.
            </p>
          </div>
        </aside>

        {/* Main panel */}
        <main className="min-w-0 space-y-6">
          {tab === "overview" ? (
            <ProOverview
              stats={stats}
              jobs={jobs}
              notifications={displayedNotifications}
              activeJobs={activeJobs}
              nextJob={nextJob}
              onGoJobs={() => setTab("jobs")}
              onGoEarnings={() => setTab("earnings")}
              onGoReviews={() => setTab("reviews")}
            />
          ) : null}
          {tab === "jobs" ? (
            <ProJobs
              jobs={jobs}
              busyId={busyId}
              onStatus={setStatus}
              focusId={focusJobId}
              onFocusDismiss={() => setFocusJobId(null)}
            />
          ) : null}
          {tab === "services" ? <ProServices serviceIds={profile.service_ids} onSaved={load} /> : null}
          {tab === "coverage" ? <ProCoverage onSaved={load} /> : null}
          {tab === "earnings" ? (
            <ProEarnings stats={stats} payouts={payouts} busyId={busyId} onRequest={requestPayout} />
          ) : null}
          {tab === "reviews" ? <ProReviews reviews={reviews} rating={Number(profile.rating)} /> : null}
          {tab === "notifications" ? (
            <ProNotifications notifications={displayedNotifications} onOpen={openJob} />
          ) : null}
          {tab === "profile" ? (
            <ProProfile
              form={profileForm}
              openForm={openProfileForm}
              onChange={setProfileForm}
              onToggleDay={toggleAvailability}
              onSave={saveProfile}
              saving={savingProfile}
              saved={profileSaved}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}
