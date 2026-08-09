// Shared map-engine plumbing: geometry helpers, colour constants and the lazy
// Google Maps loader. Used by both the coverage editor (CoverageMap) and the
// booking pin map (PinMap), so the duplicated loader that used to live in both
// files lives here exactly once.

/** The ambient google.maps namespace from @types/google.maps (value + types). */
export type GoogleMaps = typeof google.maps;

// Nashik, Maharashtra — the marketplace's home base.
export const NASHIK: [number, number] = [73.7898, 19.9975];

// Google Maps is used when an API key is provided (pasted in the Keys tab as
// VITE_GOOGLE_MAPS_API_KEY). Without it we fall back to MapLibre GL +
// OpenStreetMap, which is free, needs no key and covers India just as well.
export const GMAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || "";

export const FILL = "#2c714b";
export const ACCENT = "#f59e0b";

export const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Point-in-polygon (ray casting) for a closed [lng, lat] ring. */
export function ringContainsPoint(ring: number[][], lat: number, lng: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const lngI = Number(ring[i][0]);
    const latI = Number(ring[i][1]);
    const lngJ = Number(ring[j][0]);
    const latJ = Number(ring[j][1]);
    if (![lngI, latI, lngJ, latJ].every(Number.isFinite)) return false;
    if (latI > lat !== latJ > lat && lng < ((lngJ - lngI) * (lat - latI)) / (latJ - latI) + lngI) {
      inside = !inside;
    }
  }
  return inside;
}

/** A closed square zone (~1.3 km per side) around a locality centre point. */
export function zoneRingAround(lat: number, lng: number, d = 0.012): number[][] {
  const l = Number(lng) - d;
  const r = Number(lng) + d;
  const b = Number(lat) - d;
  const t = Number(lat) + d;
  return [
    [round6(l), round6(b)],
    [round6(r), round6(b)],
    [round6(r), round6(t)],
    [round6(l), round6(t)],
    [round6(l), round6(b)],
  ];
}

/** Converts a [lng, lat] ring to {lat, lng} literals for Google Maps paths. */
export function ringToLatLngs(ring: number[][]): google.maps.LatLngLiteral[] {
  return ring.map(([lng, lat]) => ({ lat, lng }));
}

/** Converts a Google Maps path (MVCArray of LatLng) to a closed [lng, lat] ring. */
export function pathToRing(path: google.maps.MVCArray<google.maps.LatLng>): number[][] {
  const pts: number[][] = path.getArray().map((ll) => [Number(ll.lng()), Number(ll.lat())]);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first && (!last || first[0] !== last[0] || first[1] !== last[1])) pts.push([first[0], first[1]]);
  return pts;
}

declare global {
  interface Window {
    google?: GoogleMaps;
    // Dev-only hooks used by automated browser tests (tree-shaken out of prod).
    __coverageMap?: unknown;
    __coverageState?: () => unknown;
  }
}

let googlePromise: Promise<GoogleMaps> | null = null;

/** Lazy-loads the Google Maps JavaScript API (once) and resolves the namespace. */
export function loadGoogleMaps(): Promise<GoogleMaps> {
  if (!googlePromise) {
    googlePromise = new Promise((resolve, reject) => {
      const existing = document.getElementById("gmaps-js") as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener("load", () => resolve(window.google as GoogleMaps));
        existing.addEventListener("error", () => reject(new Error("Google Maps failed to load.")));
        return;
      }
      const s = document.createElement("script");
      s.id = "gmaps-js";
      // The Drawing library is requested for the coverage editor; it's harmless
      // for the pin map and lets one cached script serve both engines.
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GMAPS_KEY)}&libraries=drawing&v=weekly`;
      s.async = true;
      s.onload = () => resolve(window.google as GoogleMaps);
      s.onerror = () => reject(new Error("Google Maps failed to load. Check your API key."));
      document.head.appendChild(s);
    });
  }
  return googlePromise;
}
