import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { FILL, loadGoogleMaps, NASHIK, pathToRing, ringToLatLngs } from "./shared";
import type { GoogleMaps } from "./shared";
import { CoverageFallback } from "./CoverageFallback";
import type { CoverageMapProps } from "./types";

/* ============================ Google Maps engine ============================
 * Used when VITE_GOOGLE_MAPS_API_KEY is set. Draws polygons with the official
 * DrawingManager and keeps every completed shape editable.
 */

// @types/google.maps stubs the Drawing library, so the small parts we use are
// declared here from the documented API.
type OverlayComplete = {
  type: google.maps.drawing.OverlayType;
  overlay: google.maps.Polygon | google.maps.Polyline | google.maps.Rectangle | google.maps.Circle | google.maps.Marker;
};

type DrawingOptions = {
  drawingMode?: google.maps.drawing.OverlayType | null;
  drawingControl?: boolean;
  drawingControlOptions?: {
    position?: google.maps.ControlPosition | null;
    drawingModes?: google.maps.drawing.OverlayType[] | null;
  };
  polygonOptions?: google.maps.PolygonOptions;
};

export function GoogleCoverageMap({ polygons, onChange, handleRef, localities }: CoverageMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const drawnRef = useRef<google.maps.Polygon[]>([]);
  const polygonsRef = useRef(polygons);
  const onChangeRef = useRef(onChange);
  const [failed, setFailed] = useState<string | null>(null);
  const [hint, setHint] = useState(true);

  useEffect(() => {
    polygonsRef.current = polygons;
    onChangeRef.current = onChange;
  }, [polygons, onChange]);

  useEffect(() => {
    let disposed = false;
    const el = containerRef.current;
    if (!el) return;

    loadGoogleMaps()
      .then((google: GoogleMaps) => {
        if (disposed || !containerRef.current) return;
        let map: google.maps.Map;
        try {
          map = new google.Map(containerRef.current, {
            center: { lat: NASHIK[1], lng: NASHIK[0] },
            zoom: 11.5,
            mapTypeId: "roadmap",
            fullscreenControl: false,
            streetViewControl: false,
          });
        } catch (err) {
          console.warn("Google Maps failed to initialise:", err);
          setFailed(err instanceof Error ? err.message : "Google Maps could not start on this device.");
          return;
        }
        mapRef.current = map;

        const emit = () => {
          onChange(
            drawnRef.current.map((p) => ({
              type: "Polygon" as const,
              coordinates: [pathToRing(p.getPath())],
            }))
          );
        };

        for (const poly of polygonsRef.current) {
          const shape = new google.Polygon({
            map,
            paths: ringToLatLngs(poly.coordinates[0]),
            strokeColor: "#1b3c2c",
            strokeWeight: 2,
            fillColor: FILL,
            fillOpacity: 0.22,
          });
          drawnRef.current.push(shape);
        }

        let dm: google.maps.drawing.DrawingManager & { setMap: (m: google.maps.Map | null) => void };
        try {
          // The bundled types stub DrawingManager's options/setMap, so construct
          // through a minimal ctor type matching the documented API.
          const Ctor = google.drawing.DrawingManager as unknown as new (
            options: DrawingOptions
          ) => google.maps.drawing.DrawingManager & { setMap: (m: google.maps.Map | null) => void };
          dm = new Ctor({
            drawingMode: google.drawing.OverlayType.POLYGON,
            drawingControl: true,
            drawingControlOptions: {
              position: google.ControlPosition.TOP_LEFT,
              drawingModes: [google.drawing.OverlayType.POLYGON],
            },
            polygonOptions: {
              strokeColor: "#1b3c2c",
              strokeWeight: 2,
              fillColor: FILL,
              fillOpacity: 0.22,
              editable: true,
            },
          });
        } catch (err) {
          console.warn("Google Maps Drawing library unavailable:", err);
          setFailed(
            "Google Maps loaded but its Drawing library is unavailable — enable the Drawing library for your API key in the Google Cloud console, or remove the key to use the built-in map."
          );
          return;
        }
        dm.setMap(map);

        google.event.addListener(dm, "overlaycomplete", (e: OverlayComplete) => {
          if (e.type !== google.drawing.OverlayType.POLYGON) {
            e.overlay.setMap(null);
            return;
          }
          const overlay = e.overlay as google.maps.Polygon;
          drawnRef.current.push(overlay);
          const path = overlay.getPath();
          google.event.addListener(path, "set_at", emit);
          google.event.addListener(path, "insert_at", emit);
          google.event.addListener(path, "remove_at", emit);
          setHint(false);
          emit();
        });
      })
      .catch((err) => {
        console.warn("Google Maps failed to load:", err);
        setFailed(
          "Google Maps couldn't load — check your VITE_GOOGLE_MAPS_API_KEY and that the Maps JavaScript API (with the Drawing library) is enabled."
        );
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
        onChangeRef.current([]);
      },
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
      <div ref={containerRef} className="h-[420px] w-full overflow-hidden rounded-2xl border border-brand-900/10" />
      <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand-950/85 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-lg">
        {hint
          ? "Draw your service area with the polygon tool (top-left)"
          : "Drag any corner or edge to reshape an area"}
      </div>
    </div>
  );
}
