import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BadgeCheck, CalendarCheck, MapPin, Search, Sparkles } from "lucide-react";
import { track } from "../../lib/analytics";
import { BRAND } from "../../lib/constants";
import { Button } from "../ui";
import { ScissorsIcon, SnowflakeIcon } from "./icons";

const HERO_CARDS = [
  {
    icon: SnowflakeIcon,
    tint: "#1d4ed8",
    title: "AC Service & Cleaning",
    price: "₹449",
    meta: "Amit D. · ★ 4.7 · 2,810 jobs",
    delay: "0s",
  },
  {
    icon: ScissorsIcon,
    tint: "#2c714b",
    title: "Salon at Home — Men",
    price: "₹199",
    meta: "Nikita M. · ★ 4.8 · 940 jobs",
    delay: "1.2s",
  },
  {
    icon: Sparkles,
    tint: "#0e7490",
    title: "Deep Home Cleaning",
    price: "₹1,499",
    meta: "Ramesh B. · ★ 4.7 · 1,920 jobs",
    delay: "2.2s",
  },
];

const STATS = [
  { value: "2,400+", label: "Verified pros" },
  { value: "48k+", label: "Bookings served" },
  { value: "4.8★", label: "Avg. rating" },
  { value: "30-day", label: "Service warranty" },
];

const QUICK_CHIPS = ["AC Service", "Home Cleaning", "Plumber", "Bridal Makeup", "Pest Control"];

export function Hero() {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    track("search", { query: query.trim() || "(all)", source: "landing_hero" });
    navigate(query.trim() ? `/services?q=${encodeURIComponent(query.trim())}` : "/services");
  };

  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-dots opacity-60" />
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-brand-200/50 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 top-40 h-80 w-80 rounded-full bg-amber-200/50 blur-3xl" />

      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-2 lg:px-8 lg:pb-24 lg:pt-20">
        {/* Left */}
        <div className="animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-brand-800/15 bg-white/80 px-3.5 py-1.5 text-xs font-bold text-brand-800 shadow-soft">
            <MapPin className="h-3.5 w-3.5 text-amber-500" />
            Now serving all of Nashik, Maharashtra
            <span className="ml-1 flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>

          <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-brand-950 sm:text-5xl lg:text-[3.4rem] text-balance">
            Trusted home services,{" "}
            <span className="relative whitespace-nowrap">
              <span className="bg-gradient-to-r from-brand-700 to-brand-500 bg-clip-text text-transparent">
                at your doorstep
              </span>
              <svg
                className="absolute -bottom-2 left-0 w-full"
                viewBox="0 0 200 9"
                fill="none"
                preserveAspectRatio="none"
              >
                <path d="M2 7C50 2 150 2 198 6" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
              </svg>
            </span>{" "}
            in {BRAND.toLowerCase()}
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-600">
            Salon, cleaning, plumbers, electricians, AC repair & more — booked in 60 seconds with verified
            professionals, fixed prices and a 30-day warranty.
          </p>

          {/* Search */}
          <form
            onSubmit={onSearch}
            className="mt-7 flex max-w-lg items-center gap-2 rounded-2xl border border-brand-900/10 bg-white p-2 shadow-lift"
          >
            <Search className="ml-2 h-5 w-5 shrink-0 text-brand-600" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try 'AC service', 'salon', 'plumber'…"
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-slate-400"
            />
            <Button type="submit" size="sm" className="shrink-0">
              Search
            </Button>
          </form>

          {/* Quick chips */}
          <div className="mt-4 flex flex-wrap gap-2">
            {QUICK_CHIPS.map((c) => (
              <button
                key={c}
                onClick={() => {
                  track("quick_search", { query: c });
                  navigate(`/services?q=${encodeURIComponent(c)}`);
                }}
                className="rounded-full border border-brand-900/10 bg-white/70 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-all hover:border-brand-600 hover:text-brand-800"
              >
                {c}
              </button>
            ))}
          </div>

          {/* Stats */}
          <div className="mt-10 grid max-w-md grid-cols-4 gap-3">
            {STATS.map((s) => (
              <div key={s.label}>
                <p className="text-lg font-extrabold text-brand-900 sm:text-xl">{s.value}</p>
                <p className="text-[11px] font-medium text-slate-500">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right — floating service cards */}
        <div className="relative hidden lg:block">
          <div className="relative mx-auto h-[430px] w-full max-w-md">
            <div className="absolute inset-0 rounded-[2.5rem] bg-gradient-to-br from-brand-700 via-brand-800 to-brand-950 shadow-lift">
              <div className="absolute inset-0 rounded-[2.5rem] bg-dots opacity-20" />
              <div className="absolute bottom-0 left-0 right-0 h-1/2 rounded-b-[2.5rem] bg-gradient-to-t from-black/30 to-transparent" />
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                <p className="text-5xl">👋</p>
                <p className="mt-3 text-xl font-extrabold text-white">Namaskar, Nashik!</p>
                <p className="mt-1 text-sm text-brand-200">What do you need done today?</p>
              </div>
            </div>

            {HERO_CARDS.map((card, i) => (
              <div
                key={card.title}
                className="absolute animate-float rounded-2xl border border-brand-900/10 bg-white p-4 shadow-lift"
                style={{
                  left: `${i === 0 ? -14 : i === 1 ? 62 : 6}%`,
                  top: `${i === 0 ? 8 : i === 1 ? 62 : 34}%`,
                  width: i === 1 ? "46%" : "40%",
                  animationDelay: card.delay,
                }}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${card.tint}1f`, color: card.tint }}
                  >
                    <card.icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold text-brand-950">{card.title}</p>
                    <p className="text-[11px] font-medium text-slate-500">{card.meta}</p>
                  </div>
                </div>
                <p className="mt-2.5 text-lg font-extrabold text-brand-800">{card.price}</p>
              </div>
            ))}

            {/* confirmation toast */}
            <div className="absolute -bottom-3 left-1/2 flex -translate-x-1/2 animate-float-slow items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2.5 shadow-lift">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                <CalendarCheck className="h-3.5 w-3.5" />
              </span>
              <p className="text-xs font-bold text-emerald-800">Booking confirmed · RC-7K2F91</p>
            </div>

            <div
              className="absolute -right-4 top-6 animate-float rounded-xl bg-white px-3.5 py-2.5 shadow-lift"
              style={{ animationDelay: "0.6s" }}
            >
              <p className="flex items-center gap-1.5 text-xs font-bold text-brand-900">
                <BadgeCheck className="h-4 w-4 text-emerald-500" /> Verified pro arriving
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
