import { useEffect, useImperativeHandle, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { Feature, FeatureCollection, LineString, Point, Polygon } from "geojson";
import { Check, MousePointer2, Pencil, Trash2 } from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoPolygon } from "../lib/types";
import { ACCENT, FILL, GMAPS_KEY, NASHIK, round6 } from "./maps/shared";
import { CoverageFallback } from "./maps/CoverageFallback";
import { GoogleCoverageMap } from "./maps/GoogleCoverageMap";
import type { CoverageMapProps } from "./maps/types";

// Re-exported for callers that import the handle type from here.
export type { CoverageMapHandle, CoverageMapProps } from "./maps/types";

type Committed = { pid: string; ring: number[][] };

/* ============================ Floating editor toolbar ============================
 * Shared by both map engines: an explicit Draw / Select / Finish / Delete control
 * so the drawing affordance is never a mystery. Draw mode is the default and
 * draws directly on the map; Select mode picks an area to move or reshape it.
 */

type EditorToolbarProps = {
  mode: "draw" | "select";
  setMode: (m: "draw" | "select") => void;
  onFinish: () => void;
  onDelete: () => void;
  canFinish: boolean;
  flash: string | null;
};

function EditorToolbar({ mode, setMode, onFinish, onDelete, canFinish, flash }: EditorToolbarProps) {
  const hint =
    mode === "draw"
      ? "Draw mode — click the map to place corners, double-click or ✓ to close"
      : "Select mode — click an area, then drag it or press Delete";
  const btn = "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all";
  return (
    <>
      <div className="absolute right-2 top-2 z-20 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMode("draw");
          }}
          title="Draw mode — click the map to place corners"
          className={`${btn} ${
            mode === "draw"
              ? "bg-brand-800 text-white shadow-soft"
              : "text-slate-600 hover:bg-brand-900/5 hover:text-brand-950"
          }`}
        >
          <Pencil className="h-3.5 w-3.5" /> Draw
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMode("select");
          }}
          title="Select mode — click an area to move or reshape it"
          className={`${btn} ${
            mode === "select"
              ? "bg-brand-800 text-white shadow-soft"
              : "text-slate-600 hover:bg-brand-900/5 hover:text-brand-950"
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5" /> Select
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFinish();
          }}
          disabled={!canFinish}
          title="Finish the shape you're drawing (double-click also works)"
          className={`${btn} ${
            canFinish
              ? "text-slate-600 hover:bg-emerald-50 hover:text-emerald-700"
              : "cursor-not-allowed text-slate-300"
          }`}
        >
          <Check className="h-3.5 w-3.5" /> Finish
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          title="Delete the selected area"
          className={`${btn} text-slate-600 hover:bg-rose-50 hover:text-rose-600`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {flash ? (
        <div className="absolute right-2 top-14 z-20 max-w-[280px] rounded-lg border border-brand-900/10 bg-white/95 px-3 py-2 text-[11px] font-semibold text-brand-900 shadow-lg backdrop-blur">
          {flash}
        </div>
      ) : null}
      <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand-950/85 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-lg">
        {hint}
      </div>
    </>
  );
}

/* ============================ MapLibre GL engine ============================
 * A small self-contained polygon editor built directly on MapLibre GL v6's
 * stable public API (sources/layers, queryRenderedFeatures, project/unproject,
 * drag handlers). No draw plugin is used: the mapbox-gl-draw plugin family has
 * no published build that works reliably with maplibre-gl v5/v6, so we draw
 * ourselves — click corners, double-click/Enter/Finish to close, drag corners to
 * reshape, drag the fill to move an area, Delete to remove the selected area.
 */

function MapLibreCoverageMap({ polygons, onChange, handleRef, localities }: CoverageMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const clearAllRef = useRef<(() => void) | null>(null);
  const finishRef = useRef<(() => void) | null>(null);
  const removeSelectedRef = useRef<(() => void) | null>(null);
  const polygonsRef = useRef<GeoPolygon[]>(polygons);
  const [failed, setFailed] = useState<string | null>(null);
  const [mode, setMode] = useState<"draw" | "select">("draw");
  const [drawing, setDrawing] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const modeRef = useRef<"draw" | "select">("draw");

  // Keep the latest polygons available to the (mount-once) map effect, so saved
  // coverage fetched after mount still seeds onto the map.
  useEffect(() => {
    polygonsRef.current = polygons;
  }, [polygons]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    // ---- editor state (kept in the effect closure — no React re-renders) ----
    let committed: Committed[] = [];
    let draft: [number, number][] = []; // in-progress polygon vertices [lng, lat]
    let cursor: [number, number] | null = null; // live mouse position while drawing
    let selected: string | null = null;
    let dragging:
      | { kind: "vertex"; pid: string; vidx: number }
      | { kind: "move"; pid: string; origin: [number, number]; origRing: number[][] }
      | null = null;
    let moved = false;
    let suppressClick = false;
    let disposed = false;
    let pidSeq = 0;
    let flashTimer = 0;
    let glProbeTimer = 0;
    let markerReady = false;
    let renderWarned = false;

    // A map that can't initialise (e.g. no WebGL2 in this browser/GPU) must never
    // take down the whole app — fall back to the locality picker instead.
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: el,
        style: {
          version: 8,
          sources: {
            osm: {
              type: "raster",
              tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
              tileSize: 256,
              attribution: "© OpenStreetMap contributors",
            },
          },
          layers: [{ id: "osm", type: "raster", source: "osm" }],
        },
        center: NASHIK,
        zoom: 11.5,
      });
    } catch (err) {
      console.warn("Coverage map failed to initialise:", err);
      setFailed(err instanceof Error ? err.message : "The map could not start on this device (WebGL2 unavailable).");
      return;
    }
    mapRef.current = map;

    // ---- GL paint smoke test (fires regardless of the load event) ----
    // Some browsers create the WebGL2 context but maplibre never paints a
    // single frame (common with blocked/software GPUs). The map "loads" fine,
    // so the event-based checks below never fire, yet every drawn shape stays
    // invisible. 2.5s after construction we read the canvas back: the 2px probe
    // dot (added on load) must be painted at the centre — otherwise the
    // renderer is dead and we switch to the area list instead of leaving a
    // silent blank map. If load never fired, a uniform blank canvas also counts
    // as dead.
    glProbeTimer = window.setTimeout(() => {
      if (disposed) return;
      try {
        const canvas = map.getCanvas();
        const probe = document.createElement("canvas");
        probe.width = canvas.width;
        probe.height = canvas.height;
        const ctx = probe.getContext("2d");
        if (!ctx) return; // cannot verify — assume the map is fine
        ctx.drawImage(canvas, 0, 0);
        const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let painted;
        if (markerReady) {
          const cx = Math.floor(canvas.width / 2);
          const cy = Math.floor(canvas.height / 2);
          let red = 0;
          for (let y = cy - 2; y <= cy + 2; y++) {
            for (let x = cx - 2; x <= cx + 2; x++) {
              const i = (y * canvas.width + x) * 4;
              if (px[i] > 190 && px[i + 1] < 100 && px[i + 2] < 100) red++;
            }
          }
          painted = red >= 3;
        } else {
          const colors = new Set();
          for (let i = 0; i < px.length; i += 64) {
            colors.add(((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4));
          }
          painted = colors.size > 2;
        }
        if (!painted) {
          console.warn("Coverage map: no GL paint detected — switching to the area list.");
          setFailed("");
        }
      } catch {
        // cannot verify — assume the map is fine
      } finally {
        try {
          map.removeLayer("coverage-gltest");
          map.removeSource("coverage-gltest-src");
        } catch {
          // already gone
        }
      }
    }, 2500);

    // When WebGL2 is unavailable maplibre doesn't always throw from the
    // constructor — it fires an error and leaves the map half-initialised
    // (and a later map.remove() can crash). Detect that and fall back to the
    // locality picker instead of letting a broken map linger.
    let mapHealthy = false;
    const failTimer = window.setTimeout(() => {
      if (!mapHealthy && !map.loaded()) {
        setFailed("The map could not start on this device — WebGL2 is unavailable in this browser.");
      }
    }, 2500);
    map.once("error", (e) => {
      const msg = (e as { error?: Error }).error?.message ?? "";
      if (/webgl/i.test(msg)) setFailed(msg);
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    map.on("error", (e) => console.warn("Coverage map:", (e as { error?: Error }).error?.message ?? e));

    const SOURCE = "coverage-draw";

    // A failed query (layer not ready yet, half-initialised map) must never kill
    // the handler that places the vertex — treat it as "nothing there".
    const featuresAt = (point: { x: number; y: number }, layers: string[]) => {
      try {
        return map.queryRenderedFeatures([point.x, point.y], { layers }) as maplibregl.MapGeoJSONFeature[];
      } catch {
        return [];
      }
    };

    const toFC = (): FeatureCollection => {
      const features: Feature[] = [];
      for (const c of committed) {
        features.push({
          type: "Feature",
          properties: { pid: c.pid },
          geometry: { type: "Polygon", coordinates: [c.ring] } as Polygon,
        });
      }
      for (const c of committed) {
        const n = c.ring.length;
        for (let i = 0; i < n; i++) {
          // skip the closing duplicate (rings are closed)
          if (i === n - 1 && c.ring[0][0] === c.ring[n - 1][0] && c.ring[0][1] === c.ring[n - 1][1]) continue;
          features.push({
            type: "Feature",
            properties: { kind: "vertex", pid: c.pid, vidx: i },
            geometry: { type: "Point", coordinates: c.ring[i] } as Point,
          });
        }
      }
      if (draft.length > 0) {
        const pts = draft.length > 1 ? draft : [draft[0], draft[0]];
        features.push({
          type: "Feature",
          properties: { kind: "draft" },
          geometry: { type: "LineString", coordinates: pts } as LineString,
        });
        if (cursor) {
          features.push({
            type: "Feature",
            properties: { kind: "draftGhost" },
            geometry: { type: "LineString", coordinates: [draft[draft.length - 1], cursor] } as LineString,
          });
        }
        for (const v of draft) {
          features.push({
            type: "Feature",
            properties: { kind: "draftVertex" },
            geometry: { type: "Point", coordinates: v } as Point,
          });
        }
      }
      return { type: "FeatureCollection", features };
    };

    const render = () => {
      const src = map.getSource(SOURCE);
      if (!src) return;
      try {
        (src as maplibregl.GeoJSONSource).setData(toFC());
      } catch (err) {
        if (!renderWarned) {
          renderWarned = true;
          console.warn("coverage draw: render", err);
        }
      }
      const sel = selected ?? "__none__";
      try {
        map.setPaintProperty("coverage-fill", "fill-opacity", ["case", ["==", ["get", "pid"], sel], 0.4, 0.22]);
        map.setPaintProperty("coverage-outline", "line-color", [
          "case",
          ["==", ["get", "pid"], sel],
          ACCENT,
          "#1b3c2c",
        ]);
        map.setPaintProperty("coverage-outline", "line-width", ["case", ["==", ["get", "pid"], sel], 4, 1.6]);
        map.setPaintProperty("coverage-vertex", "circle-radius", ["case", ["==", ["get", "pid"], sel], 5.5, 4]);
      } catch {
        // layers may not exist yet — harmless
      }
    };

    const emit = () => {
      onChange(committed.map((c) => ({ type: "Polygon", coordinates: [c.ring] }) as GeoPolygon));
    };

    const flashMsg = (msg: string) => {
      window.clearTimeout(flashTimer);
      setFlash(msg);
      flashTimer = window.setTimeout(() => {
        flashTimer = 0;
        setFlash(null);
      }, 2600);
    };

    const finalizeDraft = () => {
      const ring: number[][] = [];
      for (const v of draft) {
        const last = ring[ring.length - 1];
        if (last && Math.abs(last[0] - v[0]) < 1e-6 && Math.abs(last[1] - v[1]) < 1e-6) continue;
        ring.push([round6(v[0]), round6(v[1])]);
      }
      // drop trailing duplicates of the first vertex (double-click noise)
      while (ring.length > 1) {
        const a = ring[0];
        const b = ring[ring.length - 1];
        if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) ring.pop();
        else break;
      }
      if (ring.length < 3) {
        draft = [];
        cursor = null;
        setDrawing(false);
        render();
        return;
      }
      // close the ring so GeoJSON is valid
      const a = ring[0];
      const b = ring[ring.length - 1];
      if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);
      const pid = `p${pidSeq++}`;
      committed.push({ pid, ring });
      draft = [];
      cursor = null;
      selected = pid;
      setDrawing(false);
      flashMsg("Area added — drag a corner to reshape, or switch to Select to move it");
      render();
      emit();
    };

    const removeSelected = () => {
      if (!selected) return;
      committed = committed.filter((c) => c.pid !== selected);
      selected = null;
      setFlash(null);
      render();
      emit();
    };

    const clearAll = () => {
      committed = [];
      draft = [];
      cursor = null;
      selected = null;
      setDrawing(false);
      setFlash(null);
      render();
      emit();
    };
    clearAllRef.current = clearAll;
    finishRef.current = () => {
      if (draft.length >= 3) finalizeDraft();
    };
    removeSelectedRef.current = removeSelected;

    // Dev-only hook for automated browser tests (tree-shaken out of prod builds).
    if (import.meta.env.DEV) {
      window.__coverageMap = map;
      window.__coverageState = () => ({
        committed: committed.length,
        draft: draft.length,
        selected,
        mode: modeRef.current,
        layers: !!map.getSource(SOURCE),
      });
    }

    map.on("load", () => {
      mapHealthy = true;
      window.clearTimeout(failTimer);
      map.addSource(SOURCE, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "coverage-fill",
        type: "fill",
        source: SOURCE,
        filter: ["==", "$type", "Polygon"],
        paint: { "fill-color": FILL, "fill-opacity": 0.22 },
      });
      map.addLayer({
        id: "coverage-outline",
        type: "line",
        source: SOURCE,
        filter: ["==", "$type", "Polygon"],
        paint: { "line-color": "#1b3c2c", "line-width": 1.6 },
      });
      map.addLayer({
        id: "coverage-draft",
        type: "line",
        source: SOURCE,
        filter: ["==", ["get", "kind"], "draft"],
        paint: { "line-color": ACCENT, "line-width": 2, "line-dasharray": [2, 2] },
      });
      map.addLayer({
        id: "coverage-draftGhost",
        type: "line",
        source: SOURCE,
        filter: ["==", ["get", "kind"], "draftGhost"],
        paint: { "line-color": ACCENT, "line-width": 1.5, "line-dasharray": [1, 3] },
      });
      map.addLayer({
        id: "coverage-vertex",
        type: "circle",
        source: SOURCE,
        filter: ["==", ["get", "kind"], "vertex"],
        paint: {
          "circle-radius": 4,
          "circle-color": ACCENT,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
        },
      });
      map.addLayer({
        id: "coverage-draftVertex",
        type: "circle",
        source: SOURCE,
        filter: ["==", ["get", "kind"], "draftVertex"],
        paint: {
          "circle-radius": 4,
          "circle-color": "#fbbf24",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.2,
        },
      });
      map.doubleClickZoom.disable();

      // Mark the GL paint probe: a 2px dot at the map centre that the smoke
      // test looks for (the map is centred on NASHIK, so it sits at the canvas
      // centre). It's removed once the check runs.
      map.addSource("coverage-gltest-src", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: {},
              geometry: { type: "Point", coordinates: [NASHIK[0], NASHIK[1]] },
            },
          ],
        },
      });
      map.addLayer({
        id: "coverage-gltest",
        type: "circle",
        source: "coverage-gltest-src",
        paint: { "circle-radius": 2, "circle-color": "#ff2d55", "circle-opacity": 1 },
      });
      markerReady = true;

      // Seed saved coverage (read live from the ref — the prop may have arrived
      // after this effect mounted).
      for (const poly of polygonsRef.current) {
        const ring = (poly.coordinates[0] ?? [])
          .map(([x, y]) => [round6(x), round6(y)] as [number, number])
          .filter((v, i, arr) => i === 0 || v[0] !== arr[i - 1][0] || v[1] !== arr[i - 1][1]);
        if (ring.length >= 3) committed.push({ pid: `p${pidSeq++}`, ring });
      }
      render();
    });

    // ---- drawing ----
    // Draw mode: the map IS the canvas — clicks always place corners, even on
    // top of existing areas (this is what makes drawing feel broken when the
    // saved coverage covers the visible map). Select mode: a click picks an area
    // with loud feedback.
    map.on("click", (e) => {
      try {
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        el.focus({ preventScroll: true });
        if (modeRef.current !== "draw") {
          const hit = featuresAt(e.point, ["coverage-fill", "coverage-vertex"]).find(
            (f) => f.properties && typeof f.properties.pid === "string"
          );
          const pid = hit && hit.properties ? (hit.properties.pid as string) : null;
          if (pid) {
            if (selected !== pid) {
              selected = pid;
              flashMsg("Area selected — drag it to move, drag a corner to reshape, or press Delete");
            }
          } else {
            selected = null;
            setFlash(null);
          }
          render();
          return;
        }
        if (draft.length > 0) {
          const first = draft[0];
          const pt = map.project(first);
          if (draft.length >= 3 && Math.hypot(e.point.x - pt.x, e.point.y - pt.y) < 12) {
            finalizeDraft();
            return;
          }
        }
        draft.push([round6(e.lngLat.lng), round6(e.lngLat.lat)]);
        cursor = [round6(e.lngLat.lng), round6(e.lngLat.lat)];
        setDrawing(true);
        flashMsg(`${draft.length} corner${draft.length === 1 ? "" : "s"} placed — double-click or ✓ to finish`);
        render();
      } catch (err) {
        console.warn("coverage draw: click handler", err);
      }
    });

    map.on("dblclick", (e) => {
      try {
        e.preventDefault?.();
        if (modeRef.current !== "draw") return;
        if (draft.length >= 3) finalizeDraft();
        else if (draft.length > 0) {
          draft = [];
          cursor = null;
          setDrawing(false);
          render();
        }
      } catch (err) {
        console.warn("coverage draw: dblclick handler", err);
      }
    });

    // ---- dragging: reshape a corner or move a whole area (works in both modes) ----
    map.on("mousedown", (e) => {
      try {
        const vert = featuresAt(e.point, ["coverage-vertex"]).find(
          (f) => f.properties && typeof f.properties.vidx === "number" && typeof f.properties.pid === "string"
        );
        if (vert && vert.properties) {
          dragging = { kind: "vertex", pid: vert.properties.pid as string, vidx: vert.properties.vidx as number };
          moved = false;
          map.dragPan.disable();
          return;
        }
        const fill = featuresAt(e.point, ["coverage-fill"]).find(
          (f) => f.properties && typeof f.properties.pid === "string"
        );
        if (fill && fill.properties && typeof fill.properties.pid === "string") {
          const c = committed.find((x) => x.pid === fill.properties.pid);
          if (c) {
            dragging = {
              kind: "move",
              pid: c.pid,
              origin: [e.lngLat.lng, e.lngLat.lat],
              origRing: c.ring.map((v) => [...v]),
            };
            moved = false;
            // Deliberately do NOT disable dragPan here: a plain click on an area
            // must still reach the click handler (selection). dragPan is disabled
            // in mousemove the moment the pointer actually starts moving.
          }
        }
      } catch (err) {
        console.warn("coverage draw: mousedown", err);
      }
    });

    let raf = 0;
    map.on("mousemove", (e) => {
      try {
        if (dragging) {
          const [lng, lat] = [e.lngLat.lng, e.lngLat.lat];
          if (dragging.kind === "move" && !moved) {
            // First real movement: stop the map from panning, then start moving.
            map.dragPan.disable();
          }
          if (dragging.kind === "vertex") {
            const c = committed.find((x) => x.pid === dragging!.pid);
            if (c && c.ring[dragging.vidx]) {
              c.ring[dragging.vidx] = [round6(lng), round6(lat)];
              moved = true;
              render();
            }
          } else {
            const dLng = lng - dragging.origin[0];
            const dLat = lat - dragging.origin[1];
            const c = committed.find((x) => x.pid === dragging!.pid);
            if (c) {
              c.ring = dragging.origRing.map(([x, y]) => [round6(x + dLng), round6(y + dLat)]);
              moved = true;
              render();
            }
          }
          return;
        }
        if (draft.length > 0) {
          cursor = [round6(e.lngLat.lng), round6(e.lngLat.lat)];
          if (!raf)
            raf = requestAnimationFrame(() => {
              raf = 0;
              if (disposed) return;
              render();
            });
        }
      } catch (err) {
        console.warn("coverage draw: mousemove", err);
      }
    });

    map.on("mouseup", () => {
      try {
        if (dragging) {
          const wasMoved = moved;
          dragging = null;
          map.dragPan.enable();
          if (wasMoved) suppressClick = true;
          emit();
        }
      } catch (err) {
        console.warn("coverage draw: mouseup", err);
      }
    });
    const onMouseLeave = () => {
      if (dragging) {
        dragging = null;
        map.dragPan.enable();
      }
    };
    el.addEventListener("mouseleave", onMouseLeave);

    // ---- cursor affordances ----
    map.on("mouseenter", "coverage-vertex", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "coverage-vertex", () => {
      map.getCanvas().style.cursor = "";
    });
    map.on("mouseenter", "coverage-fill", () => {
      map.getCanvas().style.cursor = dragging ? "grabbing" : "move";
    });
    map.on("mouseleave", "coverage-fill", () => {
      map.getCanvas().style.cursor = "";
    });

    // ---- keyboard: Enter closes, Esc cancels, Backspace/Delete remove ----
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Enter") {
        if (draft.length >= 3) {
          ev.preventDefault();
          finalizeDraft();
        }
      } else if (ev.key === "Escape") {
        if (draft.length > 0) {
          draft = [];
          cursor = null;
          setDrawing(false);
          render();
        } else if (selected) {
          selected = null;
          setFlash(null);
          render();
        }
      } else if (ev.key === "Backspace") {
        if (draft.length > 0) {
          draft.pop();
          setDrawing(draft.length > 0);
          render();
        } else if (selected) {
          ev.preventDefault();
          removeSelected();
        }
      } else if (ev.key === "Delete") {
        if (selected) {
          ev.preventDefault();
          removeSelected();
        }
      }
    };
    el.tabIndex = 0;
    el.classList.add("outline-none");
    el.addEventListener("keydown", onKey);
    el.focus({ preventScroll: true });

    return () => {
      disposed = true;
      window.clearTimeout(failTimer);
      window.clearTimeout(flashTimer);
      window.clearTimeout(glProbeTimer);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("mouseleave", onMouseLeave);
      try {
        map.remove();
      } catch {
        // A map that never finished initialising (e.g. no WebGL2) can throw
        // here — there is nothing to tear down, so ignore it.
      }
      mapRef.current = null;
      clearAllRef.current = null;
      finishRef.current = null;
      removeSelectedRef.current = null;
      if (import.meta.env.DEV) {
        window.__coverageMap = undefined;
        window.__coverageState = undefined;
      }
    };
    // Mount once — the editor owns the shapes from then on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(
    handleRef,
    () => ({
      clearAll: () => clearAllRef.current?.(),
    }),
    []
  );

  if (failed !== null) {
    return (
      <CoverageFallback
        polygons={polygons}
        onChange={onChange}
        handleRef={handleRef}
        localities={localities}
        reason={failed}
      />
    );
  }

  return (
    <div className="relative">
      <div
        ref={containerRef}
        tabIndex={0}
        className={`h-[420px] w-full overflow-hidden rounded-2xl border border-brand-900/10 outline-none ${
          mode === "draw" ? "cursor-crosshair" : "cursor-default"
        }`}
      />
      <EditorToolbar
        mode={mode}
        setMode={setMode}
        onFinish={() => finishRef.current?.()}
        onDelete={() => removeSelectedRef.current?.()}
        canFinish={drawing}
        flash={flash}
      />
    </div>
  );
}

/* ============================ Engine picker ============================ */

export function CoverageMap(props: CoverageMapProps) {
  return GMAPS_KEY ? <GoogleCoverageMap {...props} /> : <MapLibreCoverageMap {...props} />;
}
