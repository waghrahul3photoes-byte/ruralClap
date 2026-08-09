import { useEffect, useImperativeHandle, useRef } from "react";
import type { Ref } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoPolygon } from "../lib/types";
import { GMAPS_KEY, loadGoogleMaps, NASHIK } from "./maps/shared";
import type { GoogleMaps } from "./maps/shared";

export type PinMapHandle = { clear: () => void };

export type LatLng = { lat: number; lng: number };

export type PinMapProps = {
  value: LatLng | null;
  onPick: (value: LatLng | null) => void;
  /** Optional coverage polygons (of the chosen pro) rendered as a green overlay. */
  coverage?: GeoPolygon[];
  handleRef?: Ref<PinMapHandle> | null;
};

const COVERAGE_FILL = "#2c714b";
const PIN_COLOR = "#dc2626";

/* ============================ MapLibre GL engine ============================ */

function MapLibrePinMap({ value, onPick, coverage = [], handleRef }: PinMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const coverageRef = useRef<GeoPolygon[]>(coverage);
  coverageRef.current = coverage;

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
      zoom: 12,
    });
    mapRef.current = map;

    const renderCoverage = () => {
      if (!map.getSource("coverage")) return;
      (map.getSource("coverage") as maplibregl.GeoJSONSource).setData({
        type: "FeatureCollection",
        features: coverageRef.current.map((p) => ({ type: "Feature", properties: {}, geometry: p })),
      });
    };

    map.on("load", () => {
      if (value) {
        markerRef.current = new maplibregl.Marker({ color: PIN_COLOR }).setLngLat([value.lng, value.lat]).addTo(map);
      }
      map.addSource("coverage", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "coverage-fill",
        type: "fill",
        source: "coverage",
        paint: { "fill-color": COVERAGE_FILL, "fill-opacity": 0.18 },
      });
      map.addLayer({
        id: "coverage-line",
        type: "line",
        source: "coverage",
        paint: { "line-color": "#1b3c2c", "line-width": 1.5 },
      });
      renderCoverage();
    });

    // Drop (or move) the pin wherever the customer clicks.
    map.on("click", (e) => {
      const lat = e.lngLat.lat;
      const lng = e.lngLat.lng;
      if (markerRef.current) markerRef.current.setLngLat([lng, lat]);
      else markerRef.current = new maplibregl.Marker({ color: PIN_COLOR }).setLngLat([lng, lat]).addTo(map);
      onPick({ lat, lng });
    });

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Mount once — the map owns its pin; the parent is the single source of truth.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the pro's coverage overlay in sync as the selection changes.
  useEffect(() => {
    const map = mapRef.current;
    if (map && map.isStyleLoaded() && map.getSource("coverage")) {
      (map.getSource("coverage") as maplibregl.GeoJSONSource).setData({
        type: "FeatureCollection",
        features: coverage.map((p) => ({ type: "Feature", properties: {}, geometry: p })),
      });
    }
  }, [coverage]);

  useImperativeHandle(
    handleRef,
    () => ({
      clear: () => {
        markerRef.current?.remove();
        markerRef.current = null;
        onPick(null);
      },
    }),
    []
  );

  return <div ref={containerRef} className="h-64 w-full overflow-hidden rounded-2xl border border-brand-900/10" />;
}

/* ============================ Google Maps engine ============================ */

function GooglePinMap({ value, onPick, coverage = [], handleRef }: PinMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const polyRef = useRef<google.maps.Polygon[]>([]);
  const coverageRef = useRef<GeoPolygon[]>(coverage);
  coverageRef.current = coverage;

  const renderCoverage = (google: GoogleMaps, map: google.maps.Map) => {
    for (const p of polyRef.current) p.setMap(null);
    polyRef.current = [];
    for (const poly of coverageRef.current) {
      const paths = poly.coordinates[0].map(([lng, lat]) => ({ lat, lng }));
      polyRef.current.push(
        new google.Polygon({
          map,
          paths,
          strokeColor: "#1b3c2c",
          strokeWeight: 1.5,
          fillColor: COVERAGE_FILL,
          fillOpacity: 0.18,
        })
      );
    }
  };

  useEffect(() => {
    let disposed = false;
    const el = containerRef.current;
    if (!el) return;

    loadGoogleMaps()
      .then((google: GoogleMaps) => {
        if (disposed || !containerRef.current) return;
        const map = new google.Map(containerRef.current, {
          center: { lat: NASHIK[1], lng: NASHIK[0] },
          zoom: 12,
          mapTypeId: "roadmap",
          fullscreenControl: false,
          streetViewControl: false,
        });
        mapRef.current = map;
        if (value) markerRef.current = new google.Marker({ map, position: { lat: value.lat, lng: value.lng } });
        renderCoverage(google, map);
        google.event.addListener(map, "click", (e: google.maps.MapMouseEvent) => {
          const lat = e.latLng?.lat() ?? 0;
          const lng = e.latLng?.lng() ?? 0;
          if (markerRef.current) markerRef.current.setPosition({ lat, lng });
          else markerRef.current = new google.Marker({ map, position: { lat, lng } });
          onPick({ lat, lng });
        });
      })
      .catch(() => {
        /* parent surfaces issues via the coverage warning / booking gate */
      });

    return () => {
      disposed = true;
      mapRef.current = null;
      markerRef.current = null;
    };
    // Mount once — same ownership model as the MapLibre engine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const google = window.google;
    if (google && mapRef.current) renderCoverage(google, mapRef.current);
  }, [coverage]);

  useImperativeHandle(
    handleRef,
    () => ({
      clear: () => {
        markerRef.current?.setMap(null);
        markerRef.current = null;
        onPick(null);
      },
    }),
    []
  );

  return <div ref={containerRef} className="h-64 w-full overflow-hidden rounded-2xl border border-brand-900/10" />;
}

/* ============================ Engine picker ============================ */

export function PinMap(props: PinMapProps) {
  return GMAPS_KEY ? <GooglePinMap {...props} /> : <MapLibrePinMap {...props} />;
}
