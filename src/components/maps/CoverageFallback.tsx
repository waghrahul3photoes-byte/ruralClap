import { useCallback, useImperativeHandle, useMemo, useState } from "react";
import { AlertTriangle, Check, MapPin, Search } from "lucide-react";
import type { GeoPolygon } from "../../lib/types";
import { ringContainsPoint, zoneRingAround } from "./shared";
import type { CoverageMapProps } from "./types";

/* ============================ Map-free list editor ============================
 * When the map engine can't start (no WebGL2 in this browser/GPU, a blocked Google
 * Maps script, etc.) we must never crash the whole app. Instead we show this
 * locality picker: choosing an area builds a ~1.3 km square zone around that
 * locality's centre (the same GeoJSON polygon contract the server already
 * validates and derives service areas from). Saved drawn shapes are preserved
 * until the pro actually changes the list and saves.
 * The same editor is also available on purpose — `manual` renders neutral copy
 * for the "Use area list" toggle in the pro panel, giving a guaranteed way to
 * set coverage even when the map misbehaves.
 */

export function CoverageFallback({
  polygons,
  onChange,
  handleRef,
  localities = [],
  reason,
  manual = false,
}: CoverageMapProps & { reason?: string; manual?: boolean }) {
  // Preselect localities whose centres already fall inside the saved coverage,
  // so switching to the list never silently drops what the pro already drew.
  const initial = useMemo(() => {
    if (polygons.length === 0 || localities.length === 0) return new Set<string>();
    const found = new Set<string>();
    for (const loc of localities) {
      const inside = polygons.some((p) => ringContainsPoint(p.coordinates[0], loc.lat, loc.lng));
      if (inside) found.add(loc.name.toLowerCase());
    }
    return found;
  }, [polygons, localities]);

  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial));
  const [q, setQ] = useState("");

  // Only ever fires from a real user action (chip toggle / Clear all) — never on
  // mount — so the pro's saved shapes are never clobbered without an edit.
  const emit = useCallback(
    (next: Set<string>) => {
      setSelected(next);
      const nextPolygons: GeoPolygon[] = localities
        .filter((l) => next.has(l.name.toLowerCase()))
        .map((l) => ({ type: "Polygon", coordinates: [zoneRingAround(l.lat, l.lng)] }));
      onChange(nextPolygons);
    },
    [localities, onChange]
  );

  useImperativeHandle(handleRef, () => ({ clearAll: () => emit(new Set()) }), [emit]);

  const query = q.trim().toLowerCase();
  const filtered = localities.filter((l) => l.name.toLowerCase().includes(query));

  if (localities.length === 0) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="text-xs text-amber-900">
          <p className="font-extrabold">The map can't render on this device{reason ? ` — ${reason}` : ""}.</p>
          <p className="mt-1">The area list is empty too — try reloading the page. Your saved coverage is safe.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`rounded-2xl border p-4 ${manual ? "border-sky-200 bg-sky-50" : "border-amber-200 bg-amber-50"}`}>
      <div className="flex items-start gap-2">
        {manual ? (
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        )}
        <div>
          <p className={`text-xs font-extrabold ${manual ? "text-sky-900" : "text-amber-900"}`}>
            {manual
              ? "Set your service areas from the list"
              : `The map can't render on this device${reason ? ` — ${reason}` : ""}.`}
          </p>
          <p className={`mt-0.5 text-xs leading-relaxed ${manual ? "text-sky-800" : "text-amber-800"}`}>
            {manual
              ? "Pick the areas you serve — each one is saved as a neighbourhood zone around that area's centre. Switch back to the map any time; drawn shapes are preserved until you change the list and save."
              : "No problem — pick the areas you serve below. Each one is saved as a neighbourhood zone around that area's centre. Your drawn shapes are preserved until you change the list."}
          </p>
        </div>
      </div>

      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search areas…"
          className="w-full rounded-xl border border-brand-900/10 bg-white py-2 pl-9 pr-3 text-sm text-brand-950 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
        />
      </div>

      <div className="mt-3 flex max-h-64 flex-wrap gap-1.5 overflow-y-auto pr-1">
        {filtered.map((loc) => {
          const key = loc.name.toLowerCase();
          const on = selected.has(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                const next = new Set(selected);
                if (on) next.delete(key);
                else next.add(key);
                emit(next);
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold capitalize transition-all ${
                on
                  ? "bg-brand-800 text-white shadow-soft"
                  : "bg-white text-slate-600 hover:bg-brand-900/5 hover:text-brand-950"
              }`}
            >
              {on ? <Check className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5 text-slate-400" />}
              {loc.name}
            </button>
          );
        })}
        {filtered.length === 0 ? <p className="px-1 py-2 text-xs text-slate-500">No areas match “{q}”.</p> : null}
      </div>

      <p className="mt-2 text-[11px] text-slate-500">
        {selected.size} area{selected.size === 1 ? "" : "s"} selected. Saved coverage is preserved until you change this
        list and save.
      </p>
    </div>
  );
}
