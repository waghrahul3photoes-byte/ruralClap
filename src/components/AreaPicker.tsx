import { useState } from "react";
import { MapPin } from "lucide-react";
import type { LatLng } from "../lib/types";
import { PinMap } from "./PinMap";
import { Select } from "./ui";

/**
 * "Does this professional serve your area?" picker — locality dropdown plus an
 * optional exact-location pin map. Choosing one clears the other, exactly as
 * the coverage-check endpoint expects (locality XOR pin). Used on the service
 * detail page and the public pro profile.
 */
export function AreaPicker({
  localities,
  locality,
  onLocality,
  pin,
  onPickPin,
  title,
}: {
  localities: string[];
  locality: string;
  onLocality: (v: string) => void;
  pin: LatLng | null;
  onPickPin: (p: LatLng | null) => void;
  /** Optional prompt rendered inline with the dropdown. */
  title?: string;
}) {
  const [pinOpen, setPinOpen] = useState(false);

  const changeLocality = (v: string) => {
    onLocality(v);
    if (v) onPickPin(null);
  };
  const pickPin = (p: LatLng | null) => {
    onPickPin(p);
    if (p) onLocality("");
  };

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {title ? <p className="text-xs font-bold text-brand-950">{title}</p> : null}
        <Select value={locality} onChange={(e) => changeLocality(e.target.value)} className="sm:w-64">
          <option value="">Select your locality…</option>
          {localities.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </Select>
        <button
          type="button"
          onClick={() => setPinOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 underline-offset-2 hover:underline"
        >
          <MapPin className="h-3.5 w-3.5" /> {pinOpen ? "Hide map" : "Pin exact location"}
        </button>
      </div>
      {pinOpen ? (
        <div className="mt-3">
          <PinMap value={pin} onPick={pickPin} className="h-48" />
          {pin ? (
            <button
              type="button"
              onClick={() => onPickPin(null)}
              className="mt-2 text-xs font-bold text-brand-700 underline-offset-2 hover:underline"
            >
              Clear pin
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
