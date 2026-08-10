import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CalendarCheck, Clapperboard, LayoutDashboard, LogOut, MapPin, Menu, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Button, Spinner } from "./ui";
import { NotificationRow } from "./NotificationRow";
import { BRAND, CITY } from "../lib/constants";
import { initials } from "../lib/utils";
import { api } from "../lib/api";
import type { AppNotification } from "../lib/types";

function NotificationBell() {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const refreshCount = async () => {
    try {
      const r = await api<{ count: number }>("/notifications/unread-count");
      setCount(r.count);
    } catch {
      /* bell stays quiet when the feed is unavailable */
    }
  };

  useEffect(() => {
    refreshCount();
    const t = setInterval(refreshCount, 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      try {
        const feed = await api<AppNotification[]>("/notifications");
        setItems(feed.slice(0, 8));
        setCount(feed.filter((n) => !n.read).length);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    }
  };

  const openItem = (n: AppNotification) => {
    if (!n.read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setCount((c) => Math.max(0, c - 1));
      api(`/notifications/${n.id}/read`, { method: "POST" }).catch(() => {});
    }
    setOpen(false);
    // Booking-linked alerts jump straight to that booking's card on My Bookings.
    if (n.booking_id) navigate(`/bookings?focus=${n.booking_id}`);
    else if (n.link) navigate(n.link);
  };

  const markAll = async () => {
    try {
      await api("/notifications/read", { method: "POST" });
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setCount(0);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={toggle}
        className="relative rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-800"
        title="Notifications"
        aria-label="Notifications"
      >
        <Bell className="h-5 w-5" />
        {count > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {count > 9 ? "9+" : count}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-bold text-slate-900">Notifications</p>
            <div className="flex items-center gap-3">
              {count > 0 ? (
                <button onClick={markAll} className="text-xs font-semibold text-brand-700 hover:text-brand-900">
                  Mark all read
                </button>
              ) : null}
              <Link
                to="/notifications"
                onClick={() => setOpen(false)}
                className="text-xs font-semibold text-slate-400 transition-colors hover:text-brand-700"
              >
                View all
              </Link>
            </div>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-slate-500">No notifications yet.</div>
            ) : (
              items.map((n) => <NotificationRow key={n.id} n={n} onOpen={openItem} variant="compact" />)
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function Navbar() {
  const { user, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const navLink = "text-sm font-semibold text-slate-600 transition-colors hover:text-brand-800";

  return (
    <header className="sticky top-0 z-40 border-b border-brand-900/5 bg-cream/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="group flex items-center gap-2.5" onClick={() => setOpen(false)}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-700 to-brand-900 text-amber-400 shadow-soft transition-transform group-hover:rotate-6">
            <Clapperboard className="h-5 w-5" />
          </span>
          <span className="leading-tight">
            <span className="block text-lg font-extrabold tracking-tight text-brand-950">{BRAND}</span>
            <span className="block text-[10px] font-bold uppercase tracking-widest text-brand-600">Home services</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex">
          <Link to="/services" className={navLink}>
            All Services
          </Link>
          <Link to="/become-pro" className={navLink}>
            Become a Pro
          </Link>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-800/10 bg-white/70 px-3 py-1.5 text-xs font-bold text-brand-800">
            <MapPin className="h-3.5 w-3.5 text-amber-500" />
            {CITY}, MH
          </span>
          {loading ? null : user ? (
            <div className="flex items-center gap-2">
              <NotificationBell />
              {user.role === "professional" || user.role === "admin" ? (
                <Link to="/dashboard">
                  <Button variant="outline" size="sm">
                    <LayoutDashboard className="h-4 w-4" />
                    Dashboard
                  </Button>
                </Link>
              ) : (
                <Link to="/bookings">
                  <Button variant="outline" size="sm">
                    <CalendarCheck className="h-4 w-4" />
                    My Bookings
                  </Button>
                </Link>
              )}
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-800 text-xs font-bold text-white">
                {initials(user.name)}
              </span>
              <button
                onClick={() => {
                  logout();
                  navigate("/");
                }}
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand-800"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link to="/auth">
              <Button size="sm">Sign in / Sign up</Button>
            </Link>
          )}
        </div>

        <button
          className="rounded-lg p-2 text-brand-900 md:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {open ? (
        <div className="animate-pop border-t border-brand-900/5 bg-cream px-4 pb-5 pt-3 md:hidden">
          <div className="flex flex-col gap-1">
            <Link
              to="/services"
              className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5"
              onClick={() => setOpen(false)}
            >
              All Services
            </Link>
            <Link
              to="/become-pro"
              className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5"
              onClick={() => setOpen(false)}
            >
              Become a Pro
            </Link>
            {user ? (
              user.role === "professional" || user.role === "admin" ? (
                <Link
                  to="/dashboard"
                  className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5"
                  onClick={() => setOpen(false)}
                >
                  Dashboard
                </Link>
              ) : (
                <Link
                  to="/bookings"
                  className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5"
                  onClick={() => setOpen(false)}
                >
                  My Bookings
                </Link>
              )
            ) : null}
            {user ? (
              <Link
                to="/notifications"
                className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5"
                onClick={() => setOpen(false)}
              >
                Notifications
              </Link>
            ) : null}
            {!user ? (
              <Link
                to="/auth"
                className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5"
                onClick={() => setOpen(false)}
              >
                Sign in / Sign up
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </header>
  );
}
