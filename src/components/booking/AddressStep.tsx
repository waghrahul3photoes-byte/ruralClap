import { useState } from "react";
import { Bookmark, BookmarkPlus, MapPin, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import type { GeoPolygon, SavedAddress } from "../../lib/types";
import type { LatLng, PinMapHandle } from "../PinMap";
import { PinMap } from "../PinMap";
import { Button, Field, Input, Select, Textarea } from "../ui";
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
  savedAddresses,
  addressError,
  savingAddress,
  onApplyAddress,
  onSaveAddress,
  onDeleteAddress,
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
  savedAddresses: SavedAddress[];
  addressError: string | null;
  savingAddress: boolean;
  onApplyAddress: (sa: SavedAddress) => void;
  onSaveAddress: (label: string) => void;
  onDeleteAddress: (id: number) => void;
}) {
  // Pure UI state for the "save this address" inline form (the wizard state
  // machine in useBooking stays the single source of truth for the fields).
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveLabel, setSaveLabel] = useState("Home");

  const commitSave = () => {
    onSaveAddress(saveLabel.trim() || "Home");
    setSaveOpen(false);
    setSaveLabel("Home");
  };

  return (
    <div>
      <h2 className="text-xl font-extrabold text-brand-950">Service address</h2>
      <p className="mt-1 text-sm text-slate-500">Where should the professional come?</p>
      <div className="mt-6 space-y-5">
        {/* Saved-address presets — tap to autofill the whole form */}
        {savedAddresses.length > 0 ? (
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-slate-400">Saved addresses</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {savedAddresses.map((sa) => (
                <div
                  key={sa.id}
                  className="group flex items-center overflow-hidden rounded-full border border-brand-900/10 bg-brand-50"
                >
                  <button
                    type="button"
                    onClick={() => onApplyAddress(sa)}
                    title={`${sa.address}${sa.locality ? `, ${sa.locality}` : ""}`}
                    className="flex items-center gap-1.5 py-1.5 pl-3 pr-1.5 text-xs font-bold text-brand-900 transition-colors hover:bg-brand-100"
                  >
                    <Bookmark
                      className={`h-3 w-3 ${sa.is_default ? "fill-brand-600 text-brand-600" : "text-brand-600"}`}
                    />
                    {sa.label}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${sa.label}`}
                    onClick={() => onDeleteAddress(sa.id)}
                    className="px-2 py-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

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

        {/* Save this address as a preset */}
        <div className="flex flex-wrap items-center gap-2">
          {saveOpen ? (
            <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-brand-900/10 bg-brand-50/60 p-3 sm:w-auto">
              <Input
                value={saveLabel}
                onChange={(e) => setSaveLabel(e.target.value)}
                maxLength={40}
                placeholder="Label — e.g. Home, Work"
                className="sm:w-52"
              />
              <Button type="button" size="sm" loading={savingAddress} onClick={commitSave}>
                <BookmarkPlus className="h-4 w-4" /> Save
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSaveOpen(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSaveOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 underline-offset-2 transition-colors hover:text-brand-900 hover:underline"
            >
              <BookmarkPlus className="h-3.5 w-3.5" /> Save this address for next time
            </button>
          )}
          {addressError ? <p className="text-xs font-semibold text-rose-600">{addressError}</p> : null}
        </div>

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
