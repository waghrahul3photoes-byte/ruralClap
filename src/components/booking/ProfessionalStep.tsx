import { MapPin, ShieldAlert, Sparkles } from "lucide-react";
import type { LatLng } from "../PinMap";
import { fmtRating, initials } from "../../lib/utils";
import { Stars } from "../ui";
import type { BookingProvider } from "./types";

/* Step 0 — pick the professional */
export function ProfessionalStep({
  serviceName,
  providers,
  providerId,
  onPick,
  allCoverage,
  hasVerdicts,
  coveredCount,
  noneCover,
  selectedProvider,
  coversLocality,
  locality,
  pin,
}: {
  serviceName: string;
  providers: BookingProvider[];
  providerId: string | "any";
  onPick: (id: string | "any") => void;
  allCoverage: Record<string, boolean>;
  hasVerdicts: boolean;
  coveredCount: number;
  noneCover: boolean;
  selectedProvider: BookingProvider | null;
  coversLocality: boolean | null;
  locality: string;
  pin: LatLng | null;
}) {
  return (
    <div>
      <h2 className="flex flex-wrap items-center gap-2 text-xl font-extrabold text-brand-950">
        Choose your professional
        {hasVerdicts ? (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              coveredCount > 0 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
            }`}
          >
            {coveredCount > 0
              ? `${coveredCount} ${coveredCount === 1 ? "serves" : "serve"} your area`
              : "None serve your area"}
          </span>
        ) : null}
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Pick a rated pro from {serviceName} in Nashik, or let us assign the best match.
      </p>

      <label
        className={`mt-5 flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-4 transition-all ${
          noneCover ? "border-amber-400 bg-amber-50 shadow-soft" : "border-brand-600 bg-brand-50"
        }`}
      >
        <input
          type="radio"
          name="provider"
          className="h-4 w-4 accent-brand-700"
          checked={providerId === "any"}
          onChange={() => onPick("any")}
        />
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-800 text-amber-300">
          <Sparkles className="h-5 w-5" />
        </span>
        <span>
          <span className="block text-sm font-bold text-brand-950">
            Any available professional
            {noneCover ? (
              <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-brand-950">
                Recommended
              </span>
            ) : null}
          </span>
          <span className="block text-xs text-slate-500">
            {noneCover
              ? "None of the listed pros cover your area — we'll match you with someone from the wider Nashik network."
              : "We assign your best-matched verified pro · free"}
          </span>
        </span>
      </label>

      <div className="mt-4 space-y-3">
        {providers.map((p) => (
          <label
            key={p.id}
            className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3 transition-all ${
              providerId === String(p.id)
                ? "border-brand-600 bg-brand-50/70"
                : "border-brand-900/10 bg-white hover:border-brand-400"
            }`}
          >
            <input
              type="radio"
              name="provider"
              className="mt-1 h-4 w-4 shrink-0 accent-brand-700"
              checked={providerId === String(p.id)}
              onChange={() => onPick(String(p.id))}
            />
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-xs font-extrabold text-white">
                  {initials(p.name)}
                </span>
                <div>
                  <p className="text-sm font-bold text-brand-950">{p.name}</p>
                  <p className="flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3 w-3" /> {p.locality} · {p.experience_years} yrs exp
                  </p>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <Stars value={p.rating} />
                <span className="font-semibold text-amber-600">{fmtRating(p.rating)}</span>
                <span className="text-slate-400">
                  ({p.reviews_count} reviews) · {p.jobs_done.toLocaleString("en-IN")} jobs
                  {p.has_coverage && p.service_areas?.length
                    ? ` · covers ${p.service_areas.length} area${p.service_areas.length === 1 ? "" : "s"}`
                    : ""}
                </span>
              </div>{" "}
              {allCoverage[String(p.id)] !== undefined ? (
                <span
                  className={`mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    allCoverage[String(p.id)] ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  <MapPin className="h-3 w-3" />
                  {allCoverage[String(p.id)] ? "Serves your area" : "Outside your area"}
                </span>
              ) : null}
            </div>
          </label>
        ))}
        {providers.length === 0 ? (
          <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
            No verified professionals listed yet — choose "Any available professional" and we'll assign one from our
            Nashik network.
          </p>
        ) : null}
      </div>

      {selectedProvider && (locality.trim().length > 1 || pin) && coversLocality === false ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <p>
            <b>{selectedProvider.name}</b> doesn't cover <b>{pin ? "your pinned location" : locality}</b>. Bookings
            outside a professional's service area are declined at checkout — pick another professional or choose{" "}
            <b>Any available professional</b>.
          </p>
        </div>
      ) : null}
    </div>
  );
}
