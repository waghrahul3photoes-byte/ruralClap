import type { Ref } from "react";
import type { CoverageLocality, GeoPolygon } from "../../lib/types";

export type CoverageMapHandle = { clearAll: () => void };

export type CoverageMapProps = {
  polygons: GeoPolygon[];
  onChange: (polygons: GeoPolygon[]) => void;
  handleRef?: Ref<CoverageMapHandle> | null;
  /** Live localities with centre coordinates — powers the map-free picker fallback. */
  localities?: CoverageLocality[];
};
