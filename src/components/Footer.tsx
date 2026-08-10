import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clapperboard, Heart, MapPin } from "lucide-react";
import { BRAND, CITY } from "../lib/constants";
import { api } from "../lib/api";

// Admin-managed in the DB — this is only a static fallback while the fetch loads
// or if the API is unreachable.
const FALLBACK_LOCALITIES = [
  "Ambad",
  "College Road",
  "Gangapur Road",
  "Indira Nagar",
  "Satpur MIDC",
  "Cidco",
  "Panchavati",
  "Nashik Road",
  "Mahatma Nagar",
  "Mhasrul",
  "Wadala Naka",
  "Canada Corner",
];

export default function Footer() {
  const [localities, setLocalities] = useState<string[]>(FALLBACK_LOCALITIES);

  useEffect(() => {
    api<string[]>("/localities")
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) setLocalities(rows);
      })
      .catch(() => {
        /* keep the fallback list */
      });
  }, []);

  return (
    <footer className="mt-20 border-t border-brand-900/10 bg-brand-950 text-brand-100">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-1">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-amber-400">
                <Clapperboard className="h-5 w-5" />
              </span>
              <span className="text-lg font-extrabold tracking-tight text-white">{BRAND}</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-brand-200/80">
              {CITY}'s trusted home services marketplace. Verified professionals, fixed prices, doorstep service —
              booked in 60 seconds.
            </p>
            <p className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1.5 text-xs font-semibold text-amber-300">
              <MapPin className="h-3.5 w-3.5" /> Serving all of {CITY}, MH
            </p>
          </div>

          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-white">Services</p>
            <ul className="mt-4 space-y-2.5 text-sm text-brand-200/80">
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/services?category=salon">
                  Salon at Home
                </Link>
              </li>
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/services?category=cleaning">
                  Home Cleaning
                </Link>
              </li>
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/services?category=plumbing">
                  Plumbing
                </Link>
              </li>
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/services?category=electrician">
                  Electricians
                </Link>
              </li>
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/services?category=ac-repair">
                  AC Repair & Service
                </Link>
              </li>
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/services?category=beauty">
                  Beauty & Mehndi
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-white">Company</p>
            <ul className="mt-4 space-y-2.5 text-sm text-brand-200/80">
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/services">
                  Browse Services
                </Link>
              </li>
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/become-pro">
                  Become a Professional
                </Link>
              </li>
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/bookings">
                  My Bookings
                </Link>
              </li>
              <li>
                <Link className="transition-colors hover:text-amber-300" to="/auth">
                  Sign in / Sign up
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-white">We cover</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {localities.slice(0, 12).map((l) => (
                <span key={l} className="rounded-full bg-white/5 px-2.5 py-1 text-xs font-medium text-brand-100/90">
                  {l}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-brand-200/60 sm:flex-row">
          <p>
            © {new Date().getFullYear()} {BRAND} · Made with <Heart className="inline h-3 w-3 text-amber-400" /> in{" "}
            {CITY}, Maharashtra
          </p>
          <p>Prices in ₹ · 30-day warranty on repairs · Fully insured visits</p>
        </div>
      </div>
    </footer>
  );
}
