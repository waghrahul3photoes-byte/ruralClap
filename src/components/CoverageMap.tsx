import { useEffect, useImperativeHandle, useRef } from "react";
import type { Ref } from "react";
import * as maplibregl from "maplibre-gl";
import MapboxDraw from "@mapbox/mapbox-gl-draw";
import "maplibre-gl/dist/maplibre-gl.css";
import "@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css";
import type { GeoPolygon } from "../lib/types";

export type CoverageMapHandle = { clearAll: () => void };

export type CoverageMapProps = {
  polygons: GeoPolygon[];
  onChange: (polygons: GeoPolygon[]) => void;
  handleRef?: Ref<CoverageMapHandle> | null;
};

// Nashik, Maharashtra — the marketplace's home base.
const NASHIK: [number, number] = [73.7898, 19.9975];

// Google Maps is used when an API key is provided (pasted in the Keys tab as
// VITE_GOOGLE_MAPS_API_KEY). Without it we fall back to MapLibre GL + OpenStreetMap,
// which is free, needs no key and covers India just as well.
const GMAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || "";

const FILL = "#2c714b";

/* ============================ MapLibre GL engine ============================ */

function MapLibreCoverageMap({ polygons, onChange, handleRef }: CoverageMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const drawRef = useRef<MapboxDraw | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = new maplibregl.Map({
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

    const draw = new MapboxDraw({
      displayControlsDefault: false,
      controls: { polygon: true, trash: true },
      defaultMode: "draw_polygon",
      styles: [
        {
          id: "coverage-fill",
          type: "fill",
          filter: ["all", ["==", "$type", "Polygon"]],
          paint: { "fill-color": FILL, "fill-opacity": 0.22 },
        },
        {
          id: "coverage-outline",
          type: "line",
          filter: ["all", ["==", "$type", "Polygon"]],
          paint: { "line-color": "#1b3c2c", "line-width": 2 },
        },
        {
          id: "coverage-vertex",
          type: "circle",
          filter: ["all", ["==", "$type", "Point"]],
          paint: { "circle-radius": 4, "circle-color": "#f59e0b" },
        },
      ],
    } as MapboxDraw.MapboxDrawOptions);

    map.addControl(draw as unknown as maplibregl.IControl, "top-left");
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    mapRef.current = map;
    drawRef.current = draw;

    const emit = () => {
      const all = draw.getAll();
      const polys: GeoPolygon[] = all.features
        .filter((f) => f.geometry.type === "Polygon")
        .map((f) => f.geometry as unknown as GeoPolygon);
      onChange(polys);
    };

    map.on("load", () => {
      for (const poly of polygons) {
        draw.add({ type: "Feature", properties: {}, geometry: poly });
      }
      emit();
    });
    // MapboxDraw fires custom "draw.*" events that MapLibre's typed event map
    // doesn't know about — same underlying Evented mechanism.
    const drawMap = map as unknown as { on: (t: string, cb: () => void) => void };
    drawMap.on("draw.create", emit);
    drawMap.on("draw.delete", emit);
    drawMap.on("draw.update", emit);

    return () => {
      map.remove();
      mapRef.current = null;
      drawRef.current = null;
    };
    // Mount once — the draw control owns the shapes from then on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(
    handleRef,
    () => ({
      clearAll: () => {
        drawRef.current?.deleteAll();
      },
    }),
    []
  );

  return <div ref={containerRef} className="h-[420px] w-full overflow-hidden rounded-2xl border border-brand-900/10" />;
}

/* ============================ Google Maps engine ============================ */

let googlePromise: Promise<unknown> | null = null;

function loadGoogleMaps(): Promise<unknown> {
  if (!googlePromise) {
    googlePromise = new Promise((resolve, reject) => {
      const existing = document.getElementById("gmaps-js") as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener("load", () => resolve((window as any).google));
        existing.addEventListener("error", () => reject(new Error("Google Maps failed to load.")));
        return;
      }
      const s = document.createElement("script");
      s.id = "gmaps-js";
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GMAPS_KEY)}&libraries=drawing&v=weekly`;
      s.async = true;
      s.onload = () => resolve((window as any).google);
      s.onerror = () => reject(new Error("Google Maps failed to load. Check your API key."));
      document.head.appendChild(s);
    });
  }
  return googlePromise;
}

function ringToLatLngs(ring: number[][]) {
  return ring.map(([lng, lat]) => ({ lat, lng }));
}

function pathToRing(path: any): number[][] {
  const pts: number[][] = path.getArray().map((ll: any) => [Number(ll.lng()), Number(ll.lat())]);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first && (!last || first[0] !== last[0] || first[1] !== last[1])) pts.push([first[0], first[1]]);
  return pts;
}

function GoogleCoverageMap({ polygons, onChange, handleRef }: CoverageMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const drawnRef = useRef<any[]>([]);

  useEffect(() => {
    let disposed = false;
    const el = containerRef.current;
    if (!el) return;

    loadGoogleMaps()
      .then((g) => {
        if (disposed || !containerRef.current) return;
        const google = g as any;
        const map = new google.maps.Map(containerRef.current, {
          center: { lat: NASHIK[1], lng: NASHIK[0] },
          zoom: 11.5,
          mapTypeId: "roadmap",
          fullscreenControl: false,
          streetViewControl: false,
        });
        mapRef.current = map;

        const emit = () => {
          onChange(
            drawnRef.current.map((p) => ({
              type: "Polygon" as const,
              coordinates: [pathToRing(p.getPath())],
            }))
          );
        };

        for (const poly of polygons) {
          const shape = new google.maps.Polygon({
            map,
            paths: ringToLatLngs(poly.coordinates[0]),
            strokeColor: "#1b3c2c",
            strokeWeight: 2,
            fillColor: FILL,
            fillOpacity: 0.22,
          });
          drawnRef.current.push(shape);
        }

        const dm = new google.maps.drawing.DrawingManager({
          drawingMode: google.maps.drawing.OverlayType.POLYGON,
          drawingControl: true,
          drawingControlOptions: {
            position: google.maps.ControlPosition.TOP_LEFT,
            drawingModes: [google.maps.drawing.OverlayType.POLYGON],
          },
          polygonOptions: {
            strokeColor: "#1b3c2c",
            strokeWeight: 2,
            fillColor: FILL,
            fillOpacity: 0.22,
            editable: true,
          },
        });
        dm.setMap(map);

        google.maps.event.addListener(dm, "overlaycomplete", (e: any) => {
          if (e.type !== google.maps.drawing.OverlayType.POLYGON) {
            e.overlay.setMap(null);
            return;
          }
          drawnRef.current.push(e.overlay);
          const path = e.overlay.getPath();
          google.maps.event.addListener(path, "set_at", emit);
          google.maps.event.addListener(path, "insert_at", emit);
          google.maps.event.addListener(path, "remove_at", emit);
          emit();
        });
      })
      .catch(() => {
        /* parent shows a toast on save failures; map stays blank */
      });

    return () => {
      disposed = true;
      mapRef.current = null;
    };
    // Mount once — the drawing manager owns the shapes from then on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(
    handleRef,
    () => ({
      clearAll: () => {
        for (const p of drawnRef.current) p.setMap(null);
        drawnRef.current = [];
        onChange([]);
      },
    }),
    []
  );

  return <div ref={containerRef} className="h-[420px] w-full overflow-hidden rounded-2xl border border-brand-900/10" />;
}

/* ============================ Engine picker ============================ */

export function CoverageMap(props: CoverageMapProps) {
  return GMAPS_KEY ? <GoogleCoverageMap {...props} /> : <MapLibreCoverageMap {...props} />;
}
