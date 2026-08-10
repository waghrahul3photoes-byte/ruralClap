import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { downloadCsv } from "../../lib/download";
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
import { useToast } from "../../components/Toast";

/**
 * The admin console's data + actions layer: nine parallel fetches on mount
 * (one per panel) and every mutation handler (verify/hold providers, booking
 * status & payment & refund, payout approvals, commission overrides, CSV
 * export). The shell renders the tabs on top of this state.
 */
export function useAdminData() {
  const { notify } = useToast();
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

  const pendingApps = providers.filter((x) => !x.verified).length;
  const pendingPayouts = payouts.filter((p) => p.status === "requested" || p.status === "approved").length;

  return {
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
  };
}
