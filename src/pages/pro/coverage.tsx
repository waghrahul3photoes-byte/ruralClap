import { useEffect, useRef, useState } from "react";
import { Check, Eraser, Info, MapPin } from "lucide-react";
import { api } from "../../lib/api";
import { Button, Spinner } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { CoverageMap } from "../../components/CoverageMap";
import type { CoverageMapHandle } from "../../components/CoverageMap";
import type { GeoPolygon, ProviderCoverage } from "../../lib/types";

/* ---------- pro coverage areas (drawn on a map) ---------- */

export default function ProCoverage({ onSaved }: { onSaved: () => void }) {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [polygons, setPolygons] = useState<GeoPolygon[]>([]);
  const [serviceAreas, setServiceAreas] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const mapHandle = useRef<CoverageMapHandle | null>(null);

  useEffect(() => {
    api<ProviderCoverage>("/providers/me/coverage")
      .then((c) => {
        setPolygons(c.coverage ?? []);
        setServiceAreas(c.service_areas ?? []);
      })
      .catch((e) => notify((e as Error).message, "info"))
      .finally(() => setLoading(false));
  }, [notify]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await api<ProviderCoverage>("/providers/me/coverage", {
        method: "PUT",
        body: { coverage: polygons },
      });
      setPolygons(res.coverage ?? []);
      setServiceAreas(res.service_areas ?? []);
      onSaved();
      notify(
        res.coverage.length === 0
          ? "Coverage cleared — you now accept bookings anywhere in Nashik."
          : `Coverage saved — ${res.service_areas.length} locality area${res.service_areas.length === 1 ? "" : "s"} covered.`,
        "success"
      );
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner className="py-20" />;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
            <MapPin className="h-5 w-5 text-brand-700" /> Coverage areas
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Draw where you serve — customers outside these areas can't book you. {polygons.length} area
            {polygons.length === 1 ? "" : "s"} drawn.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => mapHandle.current?.clearAll()}
            disabled={polygons.length === 0}
          >
            <Eraser className="h-4 w-4" /> Clear all
          </Button>
          <Button onClick={save} loading={saving}>
            <Check className="h-4 w-4" /> Save coverage
          </Button>
        </div>
      </div>

      {polygons.length === 0 ? (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <p>
            <b>No coverage set</b> — you currently accept bookings <b>anywhere in Nashik</b>. Draw your service
            areas so customers only book you where you actually work, and you never get matched too far from home.
          </p>
        </div>
      ) : null}

      <div className="mt-4">
        <CoverageMap polygons={polygons} onChange={setPolygons} handleRef={mapHandle} />
        <p className="mt-2 text-[11px] text-slate-400">
          Click to place corners, then close the shape (double-click to finish). Use the trash tool to delete a
          drawn area. India's map is covered — Nashik shows on the map by default.
        </p>
      </div>

      {serviceAreas.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-brand-900/8 bg-brand-50 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-brand-700">Derived from your map</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Localities whose centre falls inside your drawn areas — customers there can book you directly.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {serviceAreas.map((a) => (
              <span
                key={a}
                className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold capitalize text-brand-800 shadow-soft"
              >
                {a}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
