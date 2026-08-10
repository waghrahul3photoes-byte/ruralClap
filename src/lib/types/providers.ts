/* Provider profiles, coverage geometry and the coverage-check contract. */
import type { Provider, ProviderService } from "./catalog";

/** A GeoJSON Polygon with [lng, lat] coordinates (MapLibre / Google Maps order). */
export type GeoPolygon = {
  type: "Polygon";
  coordinates: number[][][];
};

/** A geographic point as produced by the PinMap (and consumed by coverage checks). */
export type LatLng = { lat: number; lng: number };

export type CoverageLocality = {
  name: string;
  lat: number;
  lng: number;
};

/** A before/after work photo stored server-side (bytes live in Postgres bytea). */
export type ProviderPhoto = {
  id: number;
  provider_id: number;
  kind: "before" | "after";
  mime: string;
  width: number;
  height: number;
  created_at: string;
};

export type ProviderCoverage = {
  coverage: GeoPolygon[];
  service_areas: string[];
  has_coverage: boolean;
  localities?: CoverageLocality[];
};

/** Per-professional coverage verdicts from GET /coverage/check. */
export type CoverageCheck = {
  results: Record<string, boolean>;
};

/** The full providers row for the signed-in pro (dashboard + profile editor). */
export type ProviderProfile = {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  bio: string | null;
  experience_years: number;
  rating: number;
  reviews_count: number;
  verified: boolean;
  locality: string | null;
  service_ids: number[];
  jobs_done: number;
  user_id: number | null;
  created_at?: string;
  pro_notes?: string | null;
  availability?: string[];
  status?: string; // active | suspended
  /** Per-pro commission override; null = inherits the per-service default. */
  commission_percent?: number | null;
};

/** Public professional profile — contact details and raw polygons are never shipped. */
export type PublicProviderProfile = Omit<Provider, "phone" | "email"> & {
  has_coverage?: boolean;
  /** Drawn service-area polygons ([lng, lat] rings) — absent/empty = serves anywhere. */
  coverage?: GeoPolygon[];
  services: ProviderService[];
};
