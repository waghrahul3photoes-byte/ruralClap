import { Component, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AlertTriangle, Check, Eraser, Info, List, MapPin, Pencil } from "lucide-react";
import { api } from "../../lib/api";
import { Button, Spinner } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { CoverageFallback } from "../../components/maps/CoverageFallback";
import { CoverageMap } from "../../components/CoverageMap";
import type { CoverageMapHandle } from "../../components/CoverageMap";
import type { CoverageLocality, GeoPolygon, ProviderCoverage } from "../../lib/types";

/* ---------- safety net: a map crash must never blank the whole app ---------- */

class CoverageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err: unknown) {
    console.error("Coverage editor crashed:", err);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="text-xs text-rose-900">
            <p className="font-extrabold">The coverage editor hit an unexpected error.</p>
            <p className="mt-1">Reload the page to try again — your saved coverage is safe.</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ---------- pro coverage areas (drawn on a map) ---------- */

export default function ProCoverage({ onSaved }: { onSaved: () => void }) {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [polygons, setPolygons] = useState<GeoPolygon[]>([]);
  const [serviceAreas, setServiceAreas] = useState<string[]>([]);
  const [localities, setLocalities] = useState<CoverageLocality[]>([]);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<"map" | "list">("map");
  const mapHandle = useRef<CoverageMapHandle | null>(null);

  useEffect(() => {
    api<ProviderCoverage>("/providers/me/coverage")
      .then((c) => {
        setPolygons(c.coverage ?? []);
        setServiceAreas(c.service_areas ?? []);
        setLocalities(c.localities ?? []);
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
      setLocalities(res.localities ?? []);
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
          <Button variant="outline" onClick={() => mapHandle.current?.clearAll()} disabled={polygons.length === 0}>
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
            <b>No coverage set</b> — you currently accept bookings <b>anywhere in Nashik</b>. Draw your service areas so
            customers only book you where you actually work, and you never get matched too far from home.
          </p>
        </div>
      ) : null}

      <div className="mt-4">
        <div className="mb-2 flex w-fit items-center gap-1 rounded-xl border border-brand-900/8 bg-white p-1 shadow-soft">
          <button
            type="button"
            onClick={() => setView("map")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
              view === "map" ? "bg-brand-800 text-white shadow-soft" : "text-slate-600 hover:bg-brand-900/5"
            }`}
          >
            <Pencil className="h-3.5 w-3.5" /> Draw on map
          </button>
          <button
            type="button"
            onClick={() => setView("list")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
              view === "list" ? "bg-brand-800 text-white shadow-soft" : "text-slate-600 hover:bg-brand-900/5"
            }`}
          >
            <List className="h-3.5 w-3.5" /> Use area list
          </button>
        </div>
        <CoverageBoundary>
          {view === "map" ? (
            <CoverageMap polygons={polygons} onChange={setPolygons} handleRef={mapHandle} localities={localities} />
          ) : (
            <CoverageFallback
              polygons={polygons}
              onChange={setPolygons}
              handleRef={mapHandle}
              localities={localities}
              manual
            />
          )}
        </CoverageBoundary>
        <p className="mt-2 text-[11px] text-slate-400">
          Tap <b>Draw</b> (default) and click the map to place corners — double-click, press Enter or tap <b>Finish</b>{" "}
          to close the shape. Clicks always add corners, even over existing areas. Switch to <b>Select</b> to click an
          area (it lights up amber) and drag it or reshape its corners; the trash button (or Delete key) removes it. Esc
          cancels. If the map misbehaves on your device, use <b>Use area list</b> instead — picking areas works
          everywhere.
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
