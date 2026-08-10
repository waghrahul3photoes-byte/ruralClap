import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  CalendarCheck,
  ChevronRight,
  Clock,
  Images,
  MapPin,
  ShieldCheck,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import type { ProviderPhoto, ProviderService, PublicProviderProfile } from "../lib/types";
import { photoUrl } from "../lib/photos";
import { CATEGORY_ICONS, DEFAULT_ICON } from "../lib/constants";
import { useCoverageCheck } from "../lib/coverage";
import { useLocalities } from "../lib/useMeta";
import { fmtRating, formatINR, initials, timeAgo } from "../lib/utils";
import { Badge, Button, Spinner, Stars } from "../components/ui";
import { AVATAR_GRADIENTS } from "../components/ProviderCard";
import CoverageMiniMap from "../components/maps/CoverageMiniMap";
import { AreaPicker } from "../components/AreaPicker";
import type { LatLng } from "../components/PinMap";

const KIND_LABEL: Record<string, string> = { before: "Before", after: "After" };

export default function ProProfile() {
  const { id } = useParams<{ id: string }>();
  const pid = Number(id);
  const [profile, setProfile] = useState<PublicProviderProfile | null>(null);
  const [photos, setPhotos] = useState<ProviderPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<ProviderPhoto | null>(null);

  // "Serves your area" verdict — reuses the bulk coverage-check endpoint.
  const localities = useLocalities();
  const [locality, setLocality] = useState("");
  const [pin, setPin] = useState<LatLng | null>(null);

  useEffect(() => {
    if (!Number.isInteger(pid) || pid <= 0) {
      setError("Invalid professional.");
      return;
    }
    let alive = true;
    setProfile(null);
    setPhotos([]);
    setError(null);
    Promise.all([api<PublicProviderProfile>(`/providers/${pid}`), api<ProviderPhoto[]>(`/providers/${pid}/photos`)])
      .then(([p, ph]) => {
        if (!alive) return;
        setProfile(p);
        setPhotos(ph);
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [pid]);

  // Coverage verdict for this pro once the customer sets a locality or pin.
  const { results: coverage } = useCoverageCheck(profile ? [profile.id] : [], locality, pin);
  const verdict = profile && (locality.trim() || pin) ? (coverage[String(profile.id)] ?? null) : null;

  // Escape closes the lightbox.
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setLightbox(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);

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

  if (!profile) return <Spinner className="py-28" />;

  // Photo ids are monotonic, so the highest id is the latest upload.
  const latest = [...photos].sort((a, b) => b.id - a.id)[0];
  const g = AVATAR_GRADIENTS[profile.id % AVATAR_GRADIENTS.length];
  const beforeCount = photos.filter((p) => p.kind === "before").length;
  const afterCount = photos.filter((p) => p.kind === "after").length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav className="mb-6 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
        <Link to="/services" className="transition-colors hover:text-brand-800">
          All services
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-brand-900">{profile.name}</span>
      </nav>

      {/* Hero */}
      <div className="rounded-3xl border border-brand-900/8 bg-white p-6 shadow-soft sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          {latest ? (
            <img
              src={photoUrl(profile.id, latest.id)}
              alt={`${profile.name} latest work`}
              loading="lazy"
              className="h-20 w-20 shrink-0 rounded-2xl object-cover shadow-sm ring-1 ring-brand-900/10"
            />
          ) : (
            <span
              className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${g} text-xl font-extrabold text-white`}
            >
              {initials(profile.name)}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-brand-950 sm:text-3xl">{profile.name}</h1>
              {profile.verified ? (
                <Badge className="bg-emerald-100 text-emerald-700">
                  <BadgeCheck className="h-3 w-3" /> Verified
                </Badge>
              ) : (
                <Badge className="bg-amber-100 text-amber-700">
                  <ShieldCheck className="h-3 w-3" /> Under review
                </Badge>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600">
                {fmtRating(profile.rating)}
                <Stars value={Number(profile.rating)} />
                <span className="text-slate-500">({profile.reviews_count} reviews)</span>
              </span>
              {profile.locality ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-brand-600" /> {profile.locality}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <Briefcase className="h-3.5 w-3.5 text-brand-600" /> {profile.experience_years}+ yrs experience
              </span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-brand-600" /> {profile.jobs_done.toLocaleString("en-IN")}+ jobs
                done
              </span>
            </div>
            {profile.bio ? (
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600">{profile.bio}</p>
            ) : null}
            {profile.service_areas && profile.service_areas.length > 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                <span className="font-semibold text-brand-900">Serves:</span> {profile.service_areas.join(", ")}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-2">
            {profile.services[0] ? (
              <>
                <Button to={`/book/${profile.services[0].slug}?provider=${profile.id}`} className="w-full">
                  <CalendarCheck className="h-4 w-4" /> Book this pro
                </Button>
                <p className="text-center text-[11px] text-slate-400">
                  Top service · {profile.services[0].name} from {formatINR(profile.services[0].price)}
                </p>
              </>
            ) : null}
            <Button to="/services" variant="outline" className="w-full">
              Book a service
            </Button>
          </div>
        </div>
      </div>

      {/* Service area */}
      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
            <MapPin className="h-5 w-5 text-brand-700" /> Service area
          </h2>
          {profile.has_coverage ? (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">
              Bookable zones
            </span>
          ) : (
            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-700">Whole of Nashik</span>
          )}
        </div>
        {profile.coverage && profile.coverage.length > 0 ? (
          <>
            <CoverageMiniMap polygons={profile.coverage} className="h-64" />
            <p className="mt-2 text-[11px] text-slate-400">
              {profile.name} serves the shaded areas — bookings outside them are blocked at checkout.
            </p>
          </>
        ) : (
          <p className="rounded-2xl border border-dashed border-brand-900/15 bg-white/60 px-5 py-10 text-center text-sm text-slate-500">
            {profile.name} serves all of Nashik — no area limits.
          </p>
        )}
      </section>

      {/* Services offered */}
      {profile.services.length > 0 ? (
        <section className="mt-8">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-extrabold text-brand-950">
            Services offered
            <span className="rounded-full bg-brand-900/5 px-2 py-0.5 text-xs font-bold text-slate-500">
              {profile.services.length}
            </span>
            {verdict !== null ? (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                  verdict ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                }`}
              >
                {verdict ? "Serves your area" : "Doesn't serve your area"}
              </span>
            ) : null}
          </h2>

          {/* Your area — verdict selector */}
          <div className="mb-4 rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft">
            <AreaPicker
              title="Check your area"
              localities={localities}
              locality={locality}
              onLocality={setLocality}
              pin={pin}
              onPickPin={setPin}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {profile.services.map((s: ProviderService) => (
              <ServiceTile key={s.id} s={s} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Work gallery */}
      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
            <Images className="h-5 w-5 text-brand-700" /> Work gallery
          </h2>
          {photos.length > 0 ? (
            <span className="rounded-full bg-brand-900/5 px-2 py-0.5 text-xs font-bold text-slate-500">
              {beforeCount} before · {afterCount} after
            </span>
          ) : null}
        </div>
        {photos.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-brand-900/15 bg-white/60 px-5 py-10 text-center text-sm text-slate-500">
            {profile.name} hasn't uploaded any work photos yet — check back soon.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {photos.map((p) => (
              <button
                key={p.id}
                onClick={() => setLightbox(p)}
                className="group relative overflow-hidden rounded-2xl border border-brand-900/8 bg-white shadow-soft transition-shadow hover:shadow-lift"
              >
                <img
                  src={photoUrl(profile.id, p.id)}
                  alt={`${KIND_LABEL[p.kind] ?? p.kind} work photo`}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <span
                  className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${
                    p.kind === "before" ? "bg-amber-600/90" : "bg-emerald-600/90"
                  }`}
                >
                  {KIND_LABEL[p.kind] ?? p.kind}
                </span>
                <span className="absolute inset-0 flex items-end justify-start bg-gradient-to-t from-black/40 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100">
                  <span className="text-[10px] font-semibold text-white">
                    {p.width}×{p.height}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Lightbox */}
      {lightbox ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/80 p-4 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <button
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
            onClick={() => setLightbox(null)}
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
          <figure className="max-h-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <img
              src={photoUrl(lightbox.provider_id, lightbox.id)}
              alt={`${KIND_LABEL[lightbox.kind] ?? lightbox.kind} work photo`}
              className="max-h-[75vh] w-auto rounded-2xl object-contain shadow-2xl"
            />
            <figcaption className="mt-3 flex items-center justify-between gap-3 text-xs text-white/80">
              <span className="font-semibold uppercase tracking-wide">
                {KIND_LABEL[lightbox.kind] ?? lightbox.kind} · {lightbox.width}×{lightbox.height}
              </span>
              <span>{timeAgo(lightbox.created_at)}</span>
            </figcaption>
          </figure>
        </div>
      ) : null}
    </div>
  );
}

function ServiceTile({ s }: { s: ProviderService }) {
  const Icon = CATEGORY_ICONS[s.category_icon] || DEFAULT_ICON;
  const tint = s.category_color || "#2c714b";
  return (
    <Link
      to={`/service/${s.slug}`}
      className="group flex items-center gap-3 rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ backgroundColor: `${tint}1f`, color: tint }}
      >
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-brand-950">{s.name}</p>
        <p className="flex items-center gap-1 text-xs text-slate-500">
          <Clock className="h-3 w-3" /> {s.duration_minutes} min · {formatINR(s.price)} {s.unit}
        </p>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700" />
    </Link>
  );
}
