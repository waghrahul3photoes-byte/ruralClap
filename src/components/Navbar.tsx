import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarCheck, Clapperboard, LayoutDashboard, LogOut, MapPin, Menu, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Button } from "./ui";
import { BRAND, CITY } from "../lib/constants";
import { initials } from "../lib/utils";

export default function Navbar() {
  const { user, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const navLink =
    "text-sm font-semibold text-slate-600 transition-colors hover:text-brand-800";

  return (
    <header className="sticky top-0 z-40 border-b border-brand-900/5 bg-cream/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="group flex items-center gap-2.5" onClick={() => setOpen(false)}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-700 to-brand-900 text-amber-400 shadow-soft transition-transform group-hover:rotate-6">
            <Clapperboard className="h-5 w-5" />
          </span>
          <span className="leading-tight">
            <span className="block text-lg font-extrabold tracking-tight text-brand-950">
              {BRAND}
            </span>
            <span className="block text-[10px] font-bold uppercase tracking-widest text-brand-600">
              Home services
            </span>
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
            <Link to="/services" className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5" onClick={() => setOpen(false)}>
              All Services
            </Link>
            <Link to="/become-pro" className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5" onClick={() => setOpen(false)}>
              Become a Pro
            </Link>
            {user ? (
              user.role === "professional" || user.role === "admin" ? (
                <Link to="/dashboard" className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5" onClick={() => setOpen(false)}>
                  Dashboard
                </Link>
              ) : (
                <Link to="/bookings" className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5" onClick={() => setOpen(false)}>
                  My Bookings
                </Link>
              )
            ) : (
              <Link to="/auth" className="rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-brand-900/5" onClick={() => setOpen(false)}>
                Sign in / Sign up
              </Link>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
