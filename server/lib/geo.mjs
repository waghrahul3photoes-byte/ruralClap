// ruralClap — geofencing helpers for professional coverage areas.
//
// Coverage is stored as an array of GeoJSON Polygon objects with [lng, lat]
// coordinates (the convention used by MapLibre GL and Google Maps). A booking's
// locality is resolved to a point (its centre from the localities table) and
// the server hard-blocks any booking whose point falls outside the chosen
// professional's drawn areas. An empty coverage array means "serves anywhere"
// (legacy behaviour — existing pros keep working until they draw areas).
import { query } from "../db.mjs";

/** Ray-casting point-in-polygon test for a single ring ([lng, lat] pairs). */
export function ringContainsPoint(ring, lat, lng) {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const lngI = Number(ring[i][0]);
    const latI = Number(ring[i][1]);
    const lngJ = Number(ring[j][0]);
    const latJ = Number(ring[j][1]);
    if (![lngI, latI, lngJ, latJ].every(Number.isFinite)) return false;
    const intersects = latI > lat !== latJ > lat && lng < ((lngJ - lngI) * (lat - latI)) / (latJ - latI) + lngI;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Point-in-polygon test for a GeoJSON Polygon (outer ring only). */
export function polygonContainsPoint(polygon, lat, lng) {
  if (!polygon || polygon.type !== "Polygon" || !Array.isArray(polygon.coordinates) || polygon.coordinates.length === 0) {
    return false;
  }
  return ringContainsPoint(polygon.coordinates[0], lat, lng);
}

/** True when any polygon in the coverage array contains the point. */
export function coverageContainsPoint(coverage, lat, lng) {
  if (!Array.isArray(coverage)) return false;
  return coverage.some((p) => polygonContainsPoint(p, lat, lng));
}

/** Build a closed square ring around a point (demo seed helper). */
export function ringAround(lat, lng, d = 0.02) {
  const b = Number(lat) - d;
  const t = Number(lat) + d;
  const l = Number(lng) - d;
  const r = Number(lng) + d;
  return [
    [l, b],
    [r, b],
    [r, t],
    [l, t],
    [l, b],
  ];
}

const MAX_POLYGONS = 12;
const MAX_VERTICES = 300;

/**
 * Validate + normalise a client-supplied coverage array. Rings are auto-closed
 * and bounded to sane sizes. Returns { ok, coverage } or { ok: false, error }.
 */
export function validateCoverage(input) {
  if (!Array.isArray(input)) return { ok: false, error: "Coverage must be an array of polygons." };
  if (input.length > MAX_POLYGONS) {
    return { ok: false, error: `At most ${MAX_POLYGONS} coverage areas are allowed — merge smaller shapes.` };
  }
  const coverage = [];
  for (const raw of input) {
    if (!raw || raw.type !== "Polygon" || !Array.isArray(raw.coordinates) || raw.coordinates.length === 0) {
      return { ok: false, error: "Each coverage area must be a GeoJSON Polygon." };
    }
    const ring = raw.coordinates[0];
    if (!Array.isArray(ring) || ring.length < 4) {
      return { ok: false, error: "A coverage area needs at least 3 corners (a closed polygon)." };
    }
    if (ring.length > MAX_VERTICES) {
      return { ok: false, error: `Coverage areas can have at most ${MAX_VERTICES} points.` };
    }
    const clean = [];
    for (const pt of ring) {
      if (!Array.isArray(pt) || pt.length < 2) {
        return { ok: false, error: "Polygon corners must be [longitude, latitude] pairs." };
      }
      const lng = Number(pt[0]);
      const lat = Number(pt[1]);
      if (!Number.isFinite(lng) || !Number.isFinite(lat) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return { ok: false, error: "Polygon corners have invalid coordinates." };
      }
      clean.push([lng, lat]);
    }
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) clean.push([first[0], first[1]]);
    if (clean.length < 4) return { ok: false, error: "A coverage area needs at least 3 corners." };
    coverage.push({ type: "Polygon", coordinates: [clean] });
  }
  return { ok: true, coverage };
}

/**
 * Which localities a pro covers: the names (lowercased) of live localities
 * whose centre point falls inside the drawn coverage. Powers the booking
 * dropdown hint, the pro panel and admin visibility.
 */
export async function deriveServiceAreas(coverage) {
  if (!Array.isArray(coverage) || coverage.length === 0) return [];
  const { rows } = await query(
    "SELECT name, lat, lng FROM localities WHERE active = TRUE AND lat IS NOT NULL AND lng IS NOT NULL"
  );
  return rows
    .filter((r) => coverageContainsPoint(coverage, Number(r.lat), Number(r.lng)))
    .map((r) => r.name.toLowerCase());
}
