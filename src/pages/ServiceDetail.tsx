import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronRight,
  Clock,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { api } from "../lib/api";
import type { ServiceDetail as ServiceDetailType } from "../lib/types";
import { CATEGORY_ICONS, DEFAULT_ICON } from "../lib/constants";
import { formatINR } from "../lib/utils";
import ProviderCard from "../components/ProviderCard";
import { Badge, Button, Spinner } from "../components/ui";

const INCLUDED = [
  "Trained, background-verified professional",
  "Hygienic & branded consumables",
  "Transparent fixed pricing — no hidden charges",
  "30-day service warranty on the job",
];

export default function ServiceDetail() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<ServiceDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!slug) return;
    setData(null);
    setError(null);
    api<ServiceDetailType>(`/services/${slug}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [slug]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <p className="text-lg font-bold text-brand-950">{error}</p>
        <Button to="/services" className="mt-4" variant="outline">
          <ArrowLeft className="h-4 w-4" /> Back to services
        </Button>
      </div>
    );
  }

  if (!data) return <Spinner className="py-28" />;

  const { service, providers } = data;
  const Icon = CATEGORY_ICONS[service.category_icon] || DEFAULT_ICON;
  const tint = service.category_color || "#2c714b";

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav className="mb-6 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
        <Link to="/services" className="transition-colors hover:text-brand-800">All services</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link to={`/services?category=${service.category_slug}`} className="transition-colors hover:text-brand-800">
          {service.category_name}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-brand-900">{service.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        {/* Main column */}
        <div>
          <div className="rounded-3xl border border-brand-900/8 bg-white p-6 shadow-soft sm:p-8">
            <div className="flex flex-wrap items-start gap-4">
              <span
                className="flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{ backgroundColor: `${tint}1f`, color: tint }}
              >
                <Icon className="h-7 w-7" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-brand-950 sm:text-3xl">
                    {service.name}
                  </h1>
                  {service.popular ? (
                    <Badge className="bg-amber-100 text-amber-700">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-500" /> Popular
                    </Badge>
                  ) : null}
                </div>
                {service.name_marathi ? (
                  <p className="mt-0.5 font-marathi text-sm text-slate-500">{service.name_marathi}</p>
                ) : null}
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{service.description}</p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 border-t border-brand-900/5 pt-5 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold text-brand-900">
                <Clock className="h-4 w-4 text-brand-600" /> ~{service.duration_minutes} min
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-brand-900">
                <Sparkles className="h-4 w-4 text-brand-600" /> {service.unit}
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-brand-900">
                <ShieldCheck className="h-4 w-4 text-brand-600" /> Insured visit
              </span>
            </div>

            <div className="mt-6 rounded-2xl bg-brand-50 p-5">
              <p className="text-sm font-bold text-brand-900">What's included</p>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {INCLUDED.map((inc) => (
                  <li key={inc} className="flex items-start gap-2 text-sm text-slate-700">
                    <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                      <Check className="h-3 w-3" />
                    </span>
                    {inc}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Providers */}
          <div className="mt-8">
            <div className="mb-4 flex items-center gap-2">
              <BadgeCheck className="h-5 w-5 text-brand-700" />
              <h2 className="text-lg font-extrabold text-brand-950">
                {providers.length > 0 ? "Top professionals near you" : "Professionals joining soon"}
              </h2>
            </div>
            {providers.length === 0 ? (
              <p className="text-sm text-slate-500">
                No verified professionals available for this service in Nashik yet. Check back soon or
                browse other services.
              </p>
            ) : (
              <div className="space-y-3">
                {providers.map((p) => (
                  <ProviderCard
                    key={p.id}
                    provider={p}
                    onBook={() => navigate(`/book/${service.slug}?provider=${p.id}`)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky booking card */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-3xl border border-brand-900/8 bg-white p-6 shadow-lift">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Starting at</p>
            <p className="mt-1 text-3xl font-extrabold text-brand-900">
              {formatINR(service.price)}
              <span className="ml-1.5 text-sm font-medium text-slate-500">{service.unit}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">No hidden charges · Pay after service</p>

            <Button
              to={`/book/${service.slug}`}
              size="lg"
              className="mt-5 w-full"
            >
              Book Now
            </Button>
            <p className="mt-3 text-center text-xs text-slate-500">
              Free cancellation up to 2 hours before the slot
            </p>

            <ul className="mt-6 space-y-2.5 border-t border-brand-900/5 pt-5 text-xs text-slate-600">
              {["Background-verified professionals", "Hygienic, branded products", "30-day service warranty", "Cash / UPI after service"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> {t}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
