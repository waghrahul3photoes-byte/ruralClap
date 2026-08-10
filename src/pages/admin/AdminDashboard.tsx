import { useCallback, useEffect, useState } from "react";
import {
  Banknote,
  CalendarCheck,
  FolderTree,
  LayoutDashboard,
  Layers,
  MapPin,
  Percent,
  ShieldCheck,
  Ticket,
  Users,
} from "lucide-react";
import { api } from "../../lib/api";
import { downloadCsv } from "../../lib/download";
import { useAuth } from "../../context/AuthContext";
import type {
  AdminBooking,
  AdminCategory,
  AdminEarnings,
  AdminLocality,
  AdminPayout,
  AdminProvider,
  AdminService,
  AdminStats,
  PromoCode,
} from "../../lib/types";
import { formatINR } from "../../lib/utils";
import { ConfirmDialog, EmptyState, Spinner } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { PageHeader } from "../dashboard-shared";
import AdminOverview from "./overview";
import AdminCommission from "./commission";
import AdminServices from "./services";
import AdminCategories from "./categories";
import AdminLocations from "./localities";
import AdminPayouts from "./payouts";
import AdminProviders from "./providers";
import AdminBookings from "./bookings";
import AdminPromos from "./promos";

/* ---------- admin dashboard shell ---------- */

const ADMIN_TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "master", label: "Master services", icon: FolderTree },
  { id: "services", label: "Services", icon: Layers },
  { id: "locations", label: "Locations", icon: MapPin },
  { id: "commission", label: "Commission", icon: Percent },
  { id: "promos", label: "Promo codes", icon: Ticket },
  { id: "payouts", label: "Payouts", icon: Banknote },
  { id: "professionals", label: "Professionals", icon: Users },
  { id: "bookings", label: "Bookings", icon: CalendarCheck },
] as const;

type AdminTabId = (typeof ADMIN_TABS)[number]["id"];

export default function AdminDashboard() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [tab, setTab] = useState<AdminTabId>("overview");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [providers, setProviders] = useState<AdminProvider[]>([]);
  const [proFilter, setProFilter] = useState<"all" | "pending" | "active" | "suspended">("all");
  const [proQ, setProQ] = useState("");
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [earnings, setEarnings] = useState<AdminEarnings | null>(null);
  const [services, setServices] = useState<AdminService[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [localities, setLocalities] = useState<AdminLocality[]>([]);
  const [payouts, setPayouts] = useState<AdminPayout[]>([]);
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [commDraft, setCommDraft] = useState<Record<number, string>>({});
  const [catFilter, setCatFilter] = useState("all");
  const [savedId, setSavedId] = useState<number | null>(null);
  const [proCommDraft, setProCommDraft] = useState<Record<number, string>>({});
  const [proBusyId, setProBusyId] = useState<number | null>(null);
  const [savedProId, setSavedProId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [refundTarget, setRefundTarget] = useState<AdminBooking | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, p, b, e, sv, po, c, lo, pr] = await Promise.all([
        api<AdminStats>("/admin/stats"),
        api<AdminProvider[]>("/admin/providers"),
        api<AdminBooking[]>("/admin/bookings"),
        api<AdminEarnings>("/admin/earnings"),
        api<AdminService[]>("/admin/services"),
        api<AdminPayout[]>("/admin/payouts"),
        api<AdminCategory[]>("/admin/categories"),
        api<AdminLocality[]>("/admin/localities"),
        api<PromoCode[]>("/admin/promos"),
      ]);
      setStats(s);
      setProviders(p);
      setBookings(b);
      setEarnings(e);
      setServices(sv);
      setPayouts(po);
      setCategories(c);
      setLocalities(lo);
      setPromos(pr);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const verify = async (p: AdminProvider, approved: boolean) => {
    setBusyId(p.id);
    try {
      await api(`/admin/providers/${p.id}/verify`, { method: "POST", body: { verified: approved } });
      await load();
      notify(
        approved ? `${p.name} approved as a professional partner.` : `${p.name}'s application was rejected.`,
        "success"
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const holdProvider = async (p: AdminProvider, status: "active" | "suspended") => {
    setBusyId(p.id);
    try {
      await api(`/admin/providers/${p.id}/status`, { method: "POST", body: { status } });
      await load();
      notify(
        status === "suspended" ? `${p.name} is now on hold.` : `${p.name} released back to the marketplace.`,
        "success"
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const setStatus = async (b: AdminBooking, status: string) => {
    setBusyId(b.id);
    try {
      await api(`/admin/bookings/${b.id}/status`, { method: "POST", body: { status } });
      await load();
      notify(`${b.service_name} marked ${status.replace("_", " ")}.`, "success");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const setPayment = async (b: AdminBooking, status: string) => {
    setBusyId(b.id);
    try {
      await api(`/admin/bookings/${b.id}/payment`, { method: "POST", body: { status } });
      await load();
      notify(`Payment for ${b.booking_code} marked ${status}.`, "success");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const refundBooking = async (b: AdminBooking) => {
    setRefundTarget(null);
    setBusyId(b.id);
    try {
      await api(`/admin/bookings/${b.id}/refund`, { method: "POST" });
      await load();
      notify("Refund initiated — the amount will be credited back to the customer.", "success");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const setPayoutStatus = async (p: AdminPayout, status: string) => {
    setBusyId(p.id);
    try {
      await api(`/admin/payouts/${p.id}/status`, { method: "POST", body: { status } });
      await load();
      notify(`Payout for ${p.provider_name} ${status.replace("_", " ")}.`, "success");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const exportEarningsCsv = async (filters?: { from?: string; to?: string; providerId?: string }) => {
    const qs = new URLSearchParams();
    if (filters?.from) qs.set("from", filters.from);
    if (filters?.to) qs.set("to", filters.to);
    if (filters?.providerId) qs.set("providerId", filters.providerId);
    const q = qs.toString();
    try {
      await downloadCsv(`/admin/earnings/export.csv${q ? `?${q}` : ""}`, "ruralclap-all-pros-earnings.csv");
    } catch (e) {
      notify((e as Error).message);
    }
  };

  const saveProCommission = async (p: AdminProvider) => {
    const raw = proCommDraft[p.id];
    let val: number | null = null;
    if (raw !== undefined && raw !== "") {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 50) {
        notify("Enter a commission between 0 and 50%, or clear it to inherit the service default.", "info");
        return;
      }
      val = n;
    }
    const isEmpty = val === null;
    setProBusyId(p.id);
    try {
      await api(`/admin/providers/${p.id}/commission`, {
        method: "POST",
        body: { commissionPercent: val },
      });
      await load();
      setProCommDraft((d) => {
        const n = { ...d };
        delete n[p.id];
        return n;
      });
      setSavedProId(p.id);
      window.setTimeout(() => setSavedProId(null), 1600);
      notify(
        isEmpty ? `${p.name} now inherits the service commission.` : `${p.name}'s commission set to ${val}%.`,
        "success"
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setProBusyId(null);
    }
  };

  const saveCommission = async (s: AdminService) => {
    const raw = commDraft[s.id];
    const val = raw === undefined ? Number(s.commission_percent) : Number(raw);
    if (raw === "" || !Number.isFinite(val) || val < 0 || val > 50) {
      notify("Enter a commission between 0 and 50%.", "info");
      return;
    }
    setBusyId(s.id);
    try {
      await api(`/admin/services/${s.id}/commission`, { method: "POST", body: { commissionPercent: val } });
      await load();
      setCommDraft((d) => {
        const n = { ...d };
        delete n[s.id];
        return n;
      });
      setSavedId(s.id);
      window.setTimeout(() => setSavedId(null), 1600);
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
        <EmptyState icon={<ShieldCheck className="h-10 w-10" />} title="Admin access only" desc={error ?? undefined} />
      </div>
    );
  }

  const pendingApps = providers.filter((x) => !x.verified).length;
  const pendingPayouts = payouts.filter((p) => p.status === "requested" || p.status === "approved").length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        eyebrow="Admin console"
        title={`Namaskar, ${user?.name.split(" ")[0] ?? "Admin"}!`}
        desc="Nashik platform overview — approvals, bookings and revenue at a glance."
        badge="Admin"
      />

      <div className="grid gap-6 lg:grid-cols-[230px_1fr]">
        {/* Sidebar navigation */}
        <aside className="h-fit rounded-2xl border border-brand-900/8 bg-white p-3 shadow-soft lg:sticky lg:top-24">
          <nav className="flex gap-1 overflow-x-auto lg:flex-col">
            {ADMIN_TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              let badge: number | null = null;
              if (t.id === "master") badge = categories.filter((x) => !x.active).length;
              if (t.id === "services") badge = services.filter((x) => !x.active).length;
              if (t.id === "locations") badge = localities.filter((x) => !x.active).length;
              if (t.id === "commission") badge = services.length;
              if (t.id === "promos") badge = promos.filter((x) => !x.active).length;
              if (t.id === "payouts") badge = pendingPayouts;
              if (t.id === "professionals") badge = pendingApps;
              if (t.id === "bookings") badge = bookings.length;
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
                  {badge !== null && badge > 0 ? (
                    <span
                      className={`ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold ${
                        t.id === "payouts" || t.id === "professionals"
                          ? "bg-amber-400 text-brand-950"
                          : active
                            ? "bg-white/20 text-white"
                            : "bg-brand-900/8 text-brand-700"
                      }`}
                    >
                      {badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
          <div className="mt-3 hidden rounded-xl bg-brand-50 p-3 lg:block">
            <p className="text-[11px] font-bold uppercase tracking-wide text-brand-700">Quick help</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Approve new professionals, manage per-service commissions and reconcile payments from here.
            </p>
          </div>
        </aside>

        {/* Active section */}
        <main className="min-w-0 space-y-6">
          {tab === "overview" ? (
            <AdminOverview stats={stats} earnings={earnings} providers={providers} onExport={exportEarningsCsv} />
          ) : null}
          {tab === "master" ? <AdminCategories categories={categories} onMutated={load} /> : null}
          {tab === "services" ? <AdminServices services={services} onMutated={load} /> : null}
          {tab === "locations" ? <AdminLocations localities={localities} onMutated={load} /> : null}
          {tab === "commission" ? (
            <AdminCommission
              services={services}
              catFilter={catFilter}
              onCatFilter={setCatFilter}
              commDraft={commDraft}
              onCommDraft={setCommDraft}
              busyId={busyId}
              savedId={savedId}
              onSave={saveCommission}
              providers={providers}
              proQ={proQ}
              onProQ={setProQ}
              proCommDraft={proCommDraft}
              onProCommDraft={setProCommDraft}
              proBusyId={proBusyId}
              savedProId={savedProId}
              onSavePro={saveProCommission}
            />
          ) : null}
          {tab === "promos" ? <AdminPromos promos={promos} onMutated={load} /> : null}
          {tab === "payouts" ? <AdminPayouts payouts={payouts} busyId={busyId} onStatus={setPayoutStatus} /> : null}
          {tab === "professionals" ? (
            <AdminProviders
              providers={providers}
              proFilter={proFilter}
              onProFilter={setProFilter}
              proQ={proQ}
              onProQ={setProQ}
              busyId={busyId}
              onVerify={verify}
              onHold={holdProvider}
            />
          ) : null}
          {tab === "bookings" ? (
            <AdminBookings
              bookings={bookings}
              busyId={busyId}
              onStatus={setStatus}
              onPayment={setPayment}
              onRefund={(b) => setRefundTarget(b)}
            />
          ) : null}
        </main>
      </div>

      {/* Refund confirmation */}
      <ConfirmDialog
        open={refundTarget !== null}
        title="Refund this booking?"
        message={`Refund ${refundTarget ? formatINR(refundTarget.total_price) : ""} for "${refundTarget?.service_name ?? ""}" (${refundTarget?.booking_code ?? ""})? The full amount will be returned to the customer's Razorpay payment method.`}
        confirmLabel="Confirm refund"
        loading={busyId === refundTarget?.id}
        onConfirm={() => refundTarget && refundBooking(refundTarget)}
        onCancel={() => setRefundTarget(null)}
      />
    </div>
  );
}
