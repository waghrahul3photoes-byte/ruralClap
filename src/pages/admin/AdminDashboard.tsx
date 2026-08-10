import { useState } from "react";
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
import { useAuth } from "../../context/AuthContext";
import { formatINR } from "../../lib/utils";
import { ConfirmDialog, EmptyState, Spinner } from "../../components/ui";
import { PageHeader } from "../dashboard-shared";
import { useAdminData } from "./useAdminData";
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
  const [tab, setTab] = useState<AdminTabId>("overview");
  const {
    stats,
    providers,
    proFilter,
    setProFilter,
    proQ,
    setProQ,
    bookings,
    earnings,
    services,
    categories,
    localities,
    payouts,
    promos,
    commDraft,
    setCommDraft,
    catFilter,
    setCatFilter,
    savedId,
    proCommDraft,
    setProCommDraft,
    proBusyId,
    savedProId,
    loading,
    error,
    busyId,
    refundTarget,
    setRefundTarget,
    load,
    verify,
    holdProvider,
    setStatus,
    setPayment,
    refundBooking,
    setPayoutStatus,
    exportEarningsCsv,
    saveProCommission,
    saveCommission,
    pendingApps,
    pendingPayouts,
  } = useAdminData();

  if (loading) return <Spinner className="py-28" />;

  if (error || !stats) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState icon={<ShieldCheck className="h-10 w-10" />} title="Admin access only" desc={error ?? undefined} />
      </div>
    );
  }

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
