import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  Clock,
  HandCoins,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Wrench,
} from "lucide-react";
import { api } from "../lib/api";
import { track } from "../lib/analytics";
import type { Category, Service } from "../lib/types";
import { BRAND, CATEGORY_ICONS, DEFAULT_ICON, TRUST_POINTS } from "../lib/constants";
import { formatINR } from "../lib/utils";
import ServiceCard from "../components/ServiceCard";
import { Button, SectionHeading, Spinner } from "../components/ui";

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

function SnowflakeIcon({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
    >
      <line x1="2" x2="22" y1="12" y2="12" />
      <line x1="12" x2="12" y1="2" y2="22" />
      <path d="m20 16-4-4 4-4" />
      <path d="m4 8 4 4-4 4" />
      <path d="m16 4-4 4-4-4" />
      <path d="m8 20 4-4 4 4" />
    </svg>
  );
}

function ScissorsIcon({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
    >
      <circle cx="6" cy="6" r="3" />
      <path d="M8.12 8.12 12 12" />
      <path d="M20 4 8.12 15.88" />
      <circle cx="6" cy="18" r="3" />
      <path d="M14.8 14.8 20 20" />
    </svg>
  );
}

export default function Landing() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [popular, setPopular] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [locCount, setLocCount] = useState(12);
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      try {
        const [cats, pops] = await Promise.all([api<Category[]>("/categories"), api<Service[]>("/services?popular=1")]);
        setCategories(cats);
        setPopular(pops);
      } catch {
        // surface nothing; page still renders shell
      } finally {
        setLoading(false);
      }
      // Live locality count from the admin-managed coverage list.
      try {
        const meta = await api<{ localities: string[] }>("/meta");
        if (Array.isArray(meta.localities) && meta.localities.length > 0) {
          setLocCount(meta.localities.length);
        }
      } catch {
        /* keep the fallback count */
      }
    })();
  }, []);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    track("search", { query: query.trim() || "(all)", source: "landing_hero" });
    navigate(query.trim() ? `/services?q=${encodeURIComponent(query.trim())}` : "/services");
  };

  const stats = useMemo(
    () => [
      { value: "2,400+", label: "Verified pros" },
      { value: "48k+", label: "Bookings served" },
      { value: "4.8★", label: "Avg. rating" },
      { value: "30-day", label: "Service warranty" },
    ],
    []
  );

  return (
    <div>
      {/* ============ HERO ============ */}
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
              {["AC Service", "Home Cleaning", "Plumber", "Bridal Makeup", "Pest Control"].map((c) => (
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
              {stats.map((s) => (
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

      {/* ============ CATEGORIES ============ */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <SectionHeading
            eyebrow="Browse by category"
            title="What do you need done?"
            desc="10 service categories, 37 services — fixed prices in ₹, no haggling."
          />
          <Link
            to="/services"
            className="hidden shrink-0 items-center gap-1 text-sm font-bold text-brand-700 transition-colors hover:text-brand-900 sm:inline-flex"
          >
            View all <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <Spinner />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {categories.map((c) => {
              const Icon = CATEGORY_ICONS[c.icon] || DEFAULT_ICON;
              return (
                <Link
                  key={c.slug}
                  to={`/services?category=${c.slug}`}
                  onClick={() => track("category_click", { category: c.slug })}
                  className="group rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
                >
                  <span
                    className="flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110"
                    style={{ backgroundColor: `${c.color}1f`, color: c.color }}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-sm font-bold leading-snug text-brand-950">{c.name}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {c.service_count} services · from{" "}
                    <span className="font-semibold text-brand-700">
                      {c.starting_price ? formatINR(c.starting_price) : "—"}
                    </span>
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* ============ POPULAR SERVICES ============ */}
      <section className="bg-white/70 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4">
            <SectionHeading
              eyebrow="Trending this week"
              title="Popular in Nashik"
              desc="Nashik ke sabse zyada booked services — summers ke liye AC, weddings ke liye beauty."
            />
            <Link
              to="/services"
              className="hidden shrink-0 items-center gap-1 text-sm font-bold text-brand-700 transition-colors hover:text-brand-900 sm:inline-flex"
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {loading ? (
            <Spinner />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {popular.slice(0, 8).map((s) => (
                <ServiceCard key={s.id} service={s} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ============ HOW IT WORKS ============ */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="How it works"
          title="Book in 60 seconds, service at your door"
          desc="No phone calls, no quotes, no waiting. Just three simple steps."
        />
        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              icon: <Search className="h-6 w-6" />,
              step: "01",
              title: "Pick a service & slot",
              desc: "Choose from fixed-price services, pick your professional and a time slot that suits you.",
            },
            {
              icon: <BadgeCheck className="h-6 w-6" />,
              step: "02",
              title: "Verified pro arrives",
              desc: "A background-checked, trained professional reaches your doorstep — masked number, tracked visit.",
            },
            {
              icon: <HandCoins className="h-6 w-6" />,
              step: "03",
              title: "Pay after service",
              desc: "Pay by cash or UPI only after the job is done. Not happy? 30-day warranty & easy refunds.",
            },
          ].map((s) => (
            <div
              key={s.step}
              className="relative overflow-hidden rounded-2xl border border-brand-900/8 bg-white p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
            >
              <span className="absolute -right-2 -top-4 text-7xl font-extrabold text-brand-900/5">{s.step}</span>
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-800 text-amber-300">
                {s.icon}
              </span>
              <h3 className="mt-4 text-lg font-bold text-brand-950">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ============ TRUST ============ */}
      <section className="relative overflow-hidden bg-brand-950 py-16">
        <div className="pointer-events-none absolute inset-0 bg-dots opacity-10" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Why ruralClap"
            title="Home services you can trust"
            desc="We obsess over trust — because a stranger entering your home is a big deal."
          />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {TRUST_POINTS.map((t) => (
              <div key={t.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
                <ShieldCheck className="h-7 w-7 text-amber-400" />
                <h3 className="mt-3 text-[15px] font-bold text-white">{t.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-brand-200/80">{t.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ COVERAGE ============ */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-brand-900/10 bg-white/80 p-8 shadow-soft lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
              <MapPin className="h-3.5 w-3.5" /> {locCount}+ localities covered
            </p>
            <h3 className="mt-3 text-2xl font-extrabold tracking-tight text-brand-950 sm:text-3xl">
              From Ambad to Gangapur Road,
              <br className="hidden sm:block" /> we're everywhere in Nashik
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Expanding to every pincode of the city — from the MIDC belts of Satpur to the villas of Serene Meadows.
            </p>
          </div>
          <div className="flex max-w-md flex-wrap gap-2">
            {[
              "Ambad",
              "Satpur",
              "Cidco",
              "Indira Nagar",
              "College Road",
              "Gangapur Road",
              "Mahatma Nagar",
              "Canada Corner",
              "Panchavati",
              "Nashik Road",
              "Mhasrul",
              "Wadala Naka",
            ].map((l) => (
              <span
                key={l}
                className="rounded-full border border-brand-900/10 bg-cream px-3 py-1.5 text-xs font-semibold text-brand-900"
              >
                {l}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ============ PRO CTA ============ */}
      <section className="mx-auto max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-400 via-amber-300 to-amber-500 px-8 py-12 shadow-lift">
          <div className="pointer-events-none absolute -right-10 -top-10 h-52 w-52 rounded-full bg-white/25 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-14 left-1/3 h-40 w-40 rounded-full bg-brand-900/10 blur-2xl" />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_auto]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-brand-950/10 px-3 py-1 text-xs font-bold text-brand-950">
                <Star className="h-3.5 w-3.5 fill-brand-950" /> For professionals
              </p>
              <h3 className="mt-3 text-3xl font-extrabold tracking-tight text-brand-950 sm:text-4xl">
                Earn up to ₹45,000/month
                <span className="font-marathi text-2xl font-bold"> · पुण्यनगरीत</span>
              </h3>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-brand-950/80">
                Join Nashik's fastest growing partner network. Free training, work tools, insurance and steady customer
                flow — no shop, no banners, no middlemen.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
              <Button to="/become-pro" size="lg" className="bg-brand-950 text-white hover:bg-brand-900">
                <Wrench className="h-5 w-5" /> Become a Professional
              </Button>
              <Button
                to="/services"
                size="lg"
                variant="outline"
                className="border-brand-950/25 bg-white/50 hover:bg-white"
              >
                <Clock className="h-5 w-5" /> Book a Service
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
