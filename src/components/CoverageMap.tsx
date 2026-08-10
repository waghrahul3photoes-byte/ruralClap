import { GMAPS_KEY } from "./maps/shared";
import { GoogleCoverageMap } from "./maps/GoogleCoverageMap";
import { MapLibreCoverageMap } from "./maps/MapLibreCoverageMap";
import type { CoverageMapProps } from "./maps/types";

// Re-exported for callers that import the handle type from here.
export type { CoverageMapHandle, CoverageMapProps } from "./maps/types";

/* ============================ Engine picker ============================
 * Both coverage-map engines (Google Maps when VITE_GOOGLE_MAPS_API_KEY is set,
 * MapLibre GL otherwise) live in ./maps — this component just picks one.
 */

export function CoverageMap(props: CoverageMapProps) {
  return GMAPS_KEY ? <GoogleCoverageMap {...props} /> : <MapLibreCoverageMap {...props} />;
}
