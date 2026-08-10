import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoPolygon } from "../../lib/types";
import { FILL, NASHIK } from "./shared";

const OUTLINE = "#1b3c2c";

/** Southwest + northeast corners across all polygon rings, or Nashik as fallback. */
function boundsOf(polygons: GeoPolygon[]): [[number, number], [number, number]] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const poly of polygons) {
    for (const ring of poly.coordinates) {
      for (const [lng, lat] of ring) {
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
        minLng = Math.min(minLng, lng);
        maxLng = Math.max(maxLng, lng);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
      }
    }
  }
  if (!Number.isFinite(minLng)) return [NASHIK, NASHIK];
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

/**
 * Small read-only map of a pro's service-area polygons. Same MapLibre + OSM
 * stack as the coverage editor, but non-interactive and without the toolbar.
 */
export default function CoverageMiniMap({ polygons, className = "" }: { polygons: GeoPolygon[]; className?: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const polygonsRef = useRef<GeoPolygon[]>(polygons);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    polygonsRef.current = polygons;
  }, [polygons]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    let disposed = false;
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
        interactive: false,
        attributionControl: { compact: true },
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;

    map.on("load", () => {
      if (disposed) return;
      const features = polygonsRef.current.map((geometry) => ({
        type: "Feature" as const,
        properties: {},
        geometry,
      }));
      map.addSource("coverage", {
        type: "geojson",
        data: { type: "FeatureCollection", features },
      });
      map.addLayer({
        id: "coverage-fill",
        type: "fill",
        source: "coverage",
        filter: ["==", "$type", "Polygon"],
        paint: { "fill-color": FILL, "fill-opacity": 0.25 },
      });
      map.addLayer({
        id: "coverage-outline",
        type: "line",
        source: "coverage",
        filter: ["==", "$type", "Polygon"],
        paint: { "line-color": OUTLINE, "line-width": 1.8 },
      });
      const [sw, ne] = boundsOf(polygonsRef.current);
      map.fitBounds([sw, ne], { padding: 28, maxZoom: 13 });
    });

    return () => {
      disposed = true;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-2xl border border-dashed border-brand-900/15 bg-white/60 text-xs text-slate-500 ${className}`}
      >
        Map preview isn't available on this device.
      </div>
    );
  }
  return <div ref={containerRef} className={`w-full overflow-hidden rounded-2xl ${className}`} />;
}
