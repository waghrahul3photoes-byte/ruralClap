import { Banknote, Clock, CreditCard, MapPin, ShieldAlert, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import type { GeoPolygon, PromoValidate, ServiceDetail as ServiceDetailType } from "../lib/types";
import type { LatLng, PinMapHandle } from "../components/PinMap";
import { PinMap } from "../components/PinMap";
import { fmtRating, formatINR, formatSlotDate, initials, slotDisabled, TIME_SLOTS } from "../lib/utils";
import { PromoInput } from "../components/PromoInput";
import { Field, Input, Select, Spinner, Stars, Textarea } from "../components/ui";

/* ---------- the four Booking wizard steps (pure presentational) ---------- */

type Provider = ServiceDetailType["providers"][number];
type Service = ServiceDetailType["service"];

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
  providers: Provider[];
  providerId: string | "any";
  onPick: (id: string | "any") => void;
  allCoverage: Record<string, boolean>;
  hasVerdicts: boolean;
  coveredCount: number;
  noneCover: boolean;
  selectedProvider: Provider | null;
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

/* Step 1 — date & time slot */
export function SlotStep({
  days,
  date,
  onDate,
  time,
  onTime,
  bookedSlots,
  availLoading,
  availFailed,
  selectedProvider,
}: {
  days: { iso: string; weekday: string; label: string }[];
  date: string;
  onDate: (iso: string) => void;
  time: string;
  onTime: (t: string) => void;
  bookedSlots: string[];
  availLoading: boolean;
  availFailed: boolean;
  selectedProvider: Provider | null;
}) {
  return (
    <div>
      <h2 className="text-xl font-extrabold text-brand-950">Pick a date & time slot</h2>
      <p className="mt-1 text-sm text-slate-500">Choose the most convenient slot for your visit.</p>

      <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
        {days.map((d) => (
          <button
            key={d.iso}
            onClick={() => onDate(d.iso)}
            className={`flex w-16 shrink-0 flex-col items-center rounded-2xl border-2 px-2 py-3 transition-all ${
              date === d.iso ? "border-brand-600 bg-brand-50" : "border-brand-900/10 bg-white hover:border-brand-400"
            }`}
          >
            <span className="text-[10px] font-bold uppercase text-slate-400">{d.weekday}</span>
            <span className="mt-1 text-sm font-extrabold text-brand-950">{d.label.split(" ")[0]}</span>
            <span className="text-[10px] font-semibold text-slate-400">{d.label.split(" ")[1]}</span>
          </button>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-5">
        {TIME_SLOTS.map((t) => {
          const past = slotDisabled(date, t);
          const booked = bookedSlots.includes(t);
          const disabled = past || booked;
          return (
            <button
              key={t}
              disabled={disabled}
              title={booked ? "Already booked" : past ? "Past time" : undefined}
              onClick={() => onTime(t)}
              className={`relative rounded-xl border-2 py-2.5 text-sm font-bold transition-all ${
                time === t
                  ? "border-brand-600 bg-brand-800 text-white"
                  : booked
                    ? "cursor-not-allowed border-rose-200 bg-rose-50 text-rose-300"
                    : past
                      ? "cursor-not-allowed border-brand-900/5 bg-brand-900/5 text-slate-300"
                      : "border-brand-900/10 bg-white text-brand-950 hover:border-brand-500"
              }`}
            >
              {t}
              {booked ? (
                <span className="pointer-events-none absolute inset-x-1 top-1/2 h-0.5 -translate-y-1/2 rotate-[-14deg] rounded-full bg-rose-300" />
              ) : null}
            </button>
          );
        })}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
        {availLoading ? (
          <>
            <Spinner className="h-3.5 w-3.5" /> Checking live availability…
          </>
        ) : availFailed ? (
          <span className="flex items-center gap-1.5 text-amber-700">
            <Clock className="h-3.5 w-3.5" /> Couldn't check live availability — we'll validate your slot at booking.
          </span>
        ) : selectedProvider ? (
          bookedSlots.length > 0 ? (
            <>
              <span className="inline-block h-2 w-2 rounded-sm bg-rose-400" />
              {bookedSlots.length} slot{bookedSlots.length === 1 ? "" : "s"} already taken for{" "}
              {selectedProvider.name.split(" ")[0]} on this date
            </>
          ) : (
            <>
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
              All slots free for {selectedProvider.name.split(" ")[0]} on this date
            </>
          )
        ) : (
          <>Slots shown in IST · morning & evening batches</>
        )}
      </p>
    </div>
  );
}

/* Step 2 — service address + pin on the coverage map */
export function AddressStep({
  localities,
  locality,
  onLocality,
  pin,
  onPickPin,
  pinHandle,
  proCoverage,
  providerId,
  coversLocality,
  selectedProvider,
  address,
  onAddress,
  landmark,
  onLandmark,
  notes,
  onNotes,
}: {
  localities: string[];
  locality: string;
  onLocality: (v: string) => void;
  pin: LatLng | null;
  onPickPin: (p: LatLng | null) => void;
  pinHandle: React.RefObject<PinMapHandle | null>;
  proCoverage: GeoPolygon[];
  providerId: string | "any";
  coversLocality: boolean | null;
  selectedProvider: Provider | null;
  address: string;
  onAddress: (v: string) => void;
  landmark: string;
  onLandmark: (v: string) => void;
  notes: string;
  onNotes: (v: string) => void;
}) {
  return (
    <div>
      <h2 className="text-xl font-extrabold text-brand-950">Service address</h2>
      <p className="mt-1 text-sm text-slate-500">Where should the professional come?</p>
      <div className="mt-6 space-y-5">
        <Field label="Locality in Nashik">
          <Select value={locality} onChange={(e) => onLocality(e.target.value)}>
            <option value="">Select locality…</option>
            {localities.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Pin your exact location (recommended)"
          hint="Drop a pin so coverage is checked against your exact address — not just the locality centre."
        >
          <div className="relative">
            <PinMap value={pin} onPick={onPickPin} coverage={proCoverage} handleRef={pinHandle} />
            {proCoverage.length > 0 ? (
              <span className="absolute left-2 top-2 z-10 inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm">
                <MapPin className="h-3 w-3" /> Coverage area
              </span>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {pin ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 font-mono text-[11px] font-bold text-rose-700">
                  <MapPin className="h-3 w-3" /> {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
                </span>
                <button
                  type="button"
                  onClick={() => pinHandle.current?.clear()}
                  className="text-xs font-bold text-brand-700 underline-offset-2 hover:underline"
                >
                  Clear pin
                </button>
              </>
            ) : (
              <span className="text-xs text-slate-400">
                {proCoverage.length > 0
                  ? "The green area is this professional's coverage — click inside it to pin your spot."
                  : "Click the map to drop a pin — coverage is checked against it."}
              </span>
            )}
          </div>
        </Field>
        {providerId !== "any" && (locality.trim().length > 1 || pin) && coversLocality === false ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <p>
              <b>{selectedProvider?.name}</b> doesn't cover <b>{pin ? "your pinned location" : locality}</b>. Bookings
              outside a professional's service area are declined at checkout. Go back and pick another professional, or
              choose <b>Any available professional</b>.
            </p>
          </div>
        ) : null}
        {providerId === "any" && (locality.trim().length > 1 || pin) ? (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p>
              We'll assign a professional who covers <b>{pin ? "your exact location" : locality}</b>.
            </p>
          </div>
        ) : null}
        <Field label="Flat / house no. & street" hint="e.g. Flat 302, Sai Residency, College Road">
          <Input value={address} onChange={(e) => onAddress(e.target.value)} placeholder="Full address with street" />
        </Field>
        <Field label="Landmark (optional)">
          <Input
            value={landmark}
            onChange={(e) => onLandmark(e.target.value)}
            placeholder="Near XYZ hospital / temple"
          />
        </Field>
        <Field label="Notes for the professional (optional)">
          <Textarea
            value={notes}
            onChange={(e) => onNotes(e.target.value)}
            placeholder="Gate code, parking, specific requirements…"
          />
        </Field>
      </div>
    </div>
  );
}

/* Step 3 — review, promo code, payment method & confirm */
export function ConfirmStep({
  service,
  selectedProvider,
  date,
  time,
  address,
  locality,
  pin,
  coversLocality,
  landmark,
  promo,
  promoInput,
  onPromoInput,
  onRemovePromo,
  promoChecking,
  promoError,
  total,
  discount,
  payable,
  paymentMethod,
  onPaymentMethod,
  payEnabled,
  submitError,
}: {
  service: Service;
  selectedProvider: Provider | null;
  date: string;
  time: string;
  address: string;
  locality: string;
  pin: LatLng | null;
  coversLocality: boolean | null;
  landmark: string;
  promo: PromoValidate | null;
  promoInput: string;
  onPromoInput: (v: string) => void;
  onRemovePromo: () => void;
  promoChecking: boolean;
  promoError: string | null;
  total: number;
  discount: number;
  payable: number;
  paymentMethod: "cod" | "upi" | "online";
  onPaymentMethod: (m: "cod" | "upi" | "online") => void;
  payEnabled: boolean;
  submitError: string | null;
}) {
  const appliedHint = promo
    ? `${promo.kind === "flat" ? `₹${promo.value} off` : `${promo.value}% off`} this booking — applied automatically.`
    : undefined;
  return (
    <div>
      <h2 className="text-xl font-extrabold text-brand-950">Review & confirm</h2>
      <p className="mt-1 text-sm text-slate-500">One last look before we confirm your booking.</p>
      <div className="mt-6 space-y-3 rounded-2xl bg-brand-50 p-5 text-sm">
        <Row label="Service" value={service.name} />
        <Row
          label="Professional"
          value={
            selectedProvider
              ? `${selectedProvider.name} · ★ ${fmtRating(selectedProvider.rating)}`
              : "Best match (assigned)"
          }
        />
        <Row label="Slot" value={`${formatSlotDate(date)} · ${time}`} />
        <Row
          label="Address"
          value={`${address}${locality ? `, ${locality}` : ""}${pin ? ` (${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)})` : ""}`}
        />
        {coversLocality === false ? (
          <Row label="Coverage" value={pin ? "May not serve your pinned location" : `May not serve ${locality}`} />
        ) : null}
        {landmark ? <Row label="Landmark" value={landmark} /> : null}
        <div className="border-t border-brand-900/10 pt-3">
          <PromoInput
            promo={promo}
            input={promoInput}
            onInput={onPromoInput}
            onRemove={onRemovePromo}
            checking={promoChecking}
            error={promoError}
            appliedHint={appliedHint}
          />
        </div>
        <div className="flex items-center justify-between border-t border-brand-900/10 pt-3">
          <span className="font-bold text-brand-950">Total</span>
          <div className="text-right">
            {discount > 0 ? (
              <p className="text-sm font-semibold text-slate-400 line-through">{formatINR(total)}</p>
            ) : null}
            <span className="text-xl font-extrabold text-brand-800">{formatINR(payable)}</span>
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-emerald-700">
          <ShieldCheck className="h-4 w-4" />{" "}
          {paymentMethod === "online"
            ? "Pay securely online via UPI / card / netbanking · free cancellation up to 2h before slot"
            : "Pay after service · free cancellation up to 2h before slot"}
        </p>
      </div>

      <div className="mt-5">
        <p className="mb-2 text-sm font-bold text-brand-900">How would you like to pay?</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            {
              id: "online",
              label: "Pay online",
              desc: "UPI · card · netbanking",
              icon: <CreditCard className="h-4 w-4" />,
              highlight: true,
            },
            {
              id: "cod",
              label: "Cash",
              desc: "Pay the pro after service",
              icon: <Banknote className="h-4 w-4" />,
              highlight: false,
            },
            {
              id: "upi",
              label: "UPI",
              desc: "Pay via UPI app after service",
              icon: <Smartphone className="h-4 w-4" />,
              highlight: false,
            },
          ]
            .filter((m) => m.id !== "online" || payEnabled)
            .map((m) => (
              <label
                key={m.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-2xl border-2 p-3.5 transition-all ${
                  paymentMethod === m.id
                    ? "border-brand-600 bg-brand-50"
                    : m.highlight
                      ? "border-dashed border-amber-400 bg-amber-50/40 hover:border-amber-500"
                      : "border-brand-900/10 bg-white hover:border-brand-400"
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-brand-700"
                  checked={paymentMethod === m.id}
                  onChange={() => onPaymentMethod(m.id as "cod" | "upi" | "online")}
                />
                <span>
                  <span className="flex items-center gap-1.5 text-sm font-bold text-brand-950">
                    {m.icon} {m.label}
                    {m.highlight ? (
                      <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-brand-950">
                        New
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">{m.desc}</span>
                </span>
              </label>
            ))}
        </div>
        {!payEnabled ? (
          <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-xs text-slate-500">
            <CreditCard className="h-3.5 w-3.5 shrink-0 text-brand-600" />
            Online payments are being switched on — for now, pay after the service.
          </p>
        ) : null}
      </div>
      {submitError ? (
        <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{submitError}</p>
      ) : null}
    </div>
  );
}

/* Summary row used on the confirm step */
export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="text-right font-semibold text-brand-950">{value}</span>
    </div>
  );
}
