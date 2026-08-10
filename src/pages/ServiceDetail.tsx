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
import { track } from "../lib/analytics";
import type { LatLng, ServiceDetail as ServiceDetailType } from "../lib/types";
import { CATEGORY_ICONS, DEFAULT_ICON } from "../lib/constants";
import { formatINR } from "../lib/utils";
import { coverageSummary, useCoverageCheck } from "../lib/coverage";
import { usePromo } from "../lib/usePromo";
import { useLocalities } from "../lib/useMeta";
import ProviderCard from "../components/ProviderCard";
import { AreaPicker } from "../components/AreaPicker";
import { PromoInput } from "../components/PromoInput";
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

  const localities = useLocalities();
  const [locality, setLocality] = useState("");
  const [pin, setPin] = useState<LatLng | null>(null);

  // Bulk coverage check — badges each pro once a locality or pin is chosen.
  const providerIds = data ? data.providers.map((p) => p.id) : [];
  const { results: coverage, checking, error: checkError } = useCoverageCheck(providerIds, locality, pin);

  useEffect(() => {
    if (!slug) return;
    setData(null);
    setError(null);
    api<ServiceDetailType>(`/services/${slug}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [slug]);

  // Promo code: auto-validated against the starting price as the customer
  // types. The booking page re-validates server-side at confirm — this is a
  // preview so the discount shows up right here on the service card.
  const {
    input: promoInput,
    setInput: setPromoInput,
    promo,
    error: promoError,
    checking: promoChecking,
    remove: removePromo,
  } = usePromo(data?.service?.price ?? 0);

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

  const { coveredCount, hasVerdicts } = coverageSummary(coverage, providers);

  const discount = promo?.discount ?? 0;
  const payable = Math.max(0, service.price - discount);
  const promoQs = promo ? `&promo=${encodeURIComponent(promo.code)}` : "";

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav className="mb-6 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
        <Link to="/services" className="transition-colors hover:text-brand-800">
          All services
        </Link>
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
                  <h1 className="text-2xl font-extrabold tracking-tight text-brand-950 sm:text-3xl">{service.name}</h1>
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
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <BadgeCheck className="h-5 w-5 text-brand-700" />
              <h2 className="text-lg font-extrabold text-brand-950">
                {providers.length > 0 ? "Top professionals near you" : "Professionals joining soon"}
              </h2>
              {hasVerdicts ? (
                coveredCount > 0 ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">
                    {coveredCount} {coveredCount === 1 ? "serves" : "serve"} your area
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">
                    None serve your area
                  </span>
                )
              ) : null}
            </div>

            {providers.length > 0 ? (
              <div className="mb-4 rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-brand-950">Which professionals serve your area?</p>
                  {checking ? (
                    <span className="text-[11px] text-slate-400">Checking coverage…</span>
                  ) : checkError ? (
                    <span className="text-[11px] font-semibold text-rose-600">{checkError}</span>
                  ) : null}
                </div>
                <div className="mt-3">
                  <AreaPicker
                    localities={localities}
                    locality={locality}
                    onLocality={setLocality}
                    pin={pin}
                    onPickPin={setPin}
                  />
                </div>
                {hasVerdicts ? (
                  <p className="mt-2 text-[11px] text-slate-500">
                    Badges update live as you change your area — coverage is finalised when you book.
                  </p>
                ) : null}
              </div>
            ) : null}

            {providers.length === 0 ? (
              <p className="text-sm text-slate-500">
                No verified professionals available for this service in Nashik yet. Check back soon or browse other
                services.
              </p>
            ) : (
              <div className="space-y-3">
                {providers.map((p) => (
                  <ProviderCard
                    key={p.id}
                    provider={p}
                    covers={coverage[String(p.id)]}
                    onBook={() => {
                      track("booking_started", { service: service.slug, provider: p.id, source: "provider_card" });
                      navigate(`/book/${service.slug}?provider=${p.id}${promoQs}`);
                    }}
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
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              {discount > 0 ? (
                <p className="text-lg font-semibold text-slate-400 line-through">{formatINR(service.price)}</p>
              ) : null}
              <p className="text-3xl font-extrabold text-brand-900">
                {formatINR(payable)}
                <span className="ml-1.5 text-sm font-medium text-slate-500">{service.unit}</span>
              </p>
            </div>
            <p className="mt-1 text-xs text-slate-500">No hidden charges · Pay after service</p>

            <div className="mt-4 rounded-2xl border border-brand-900/8 bg-brand-50/60 p-3">
              <PromoInput
                promo={promo}
                input={promoInput}
                onInput={setPromoInput}
                onRemove={removePromo}
                checking={promoChecking}
                error={promoError}
              />
            </div>

            <Button
              to={`/book/${service.slug}${promo ? `?promo=${encodeURIComponent(promo.code)}` : ""}`}
              size="lg"
              className="mt-4 w-full"
              onClick={() => track("booking_started", { service: service.slug, source: "hero_button" })}
            >
              {promo ? `Book Now with ${promo.code}` : "Book Now"}
            </Button>
            <p className="mt-3 text-center text-xs text-slate-500">Free cancellation up to 2 hours before the slot</p>

            <ul className="mt-6 space-y-2.5 border-t border-brand-900/5 pt-5 text-xs text-slate-600">
              {[
                "Background-verified professionals",
                "Hygienic, branded products",
                "30-day service warranty",
                "Cash / UPI after service",
              ].map((t) => (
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
