import { MapPin, ShieldAlert, ShieldCheck } from "lucide-react";
import type { GeoPolygon } from "../../lib/types";
import type { LatLng, PinMapHandle } from "../PinMap";
import { PinMap } from "../PinMap";
import { Field, Input, Select, Textarea } from "../ui";
import type { BookingProvider } from "./types";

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
  selectedProvider: BookingProvider | null;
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
