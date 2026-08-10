import { useEffect, useState } from "react";
import { api } from "./api";
import type { CoverageCheck, LatLng } from "./types";

/* ---------- bulk coverage checks (shared by service detail / booking / pro profile) ---------- */

/**
 * Bulk coverage verdict for a set of professionals against the customer's
 * chosen area (a locality name or an exact lat/lng pin). Fires whenever the
 * area or the provider list changes and clears itself when no area is set.
 *
 * Returns `results` keyed by provider id; a provider only appears once a
 * verdict is known for them.
 */
export function useCoverageCheck(
  providerIds: number[],
  locality: string,
  pin: LatLng | null
): { results: Record<string, boolean>; checking: boolean; error: string | null } {
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Join to a string so new array identities from the caller don't refire the check.
  const idsKey = providerIds.join(",");

  useEffect(() => {
    if (!idsKey || (!locality.trim() && !pin)) {
      setResults({});
      setChecking(false);
      setError(null);
      return;
    }
    let alive = true;
    setChecking(true);
    setError(null);
    const qs = new URLSearchParams({ providerIds: idsKey });
    if (pin) {
      qs.set("lat", String(pin.lat));
      qs.set("lng", String(pin.lng));
    } else {
      qs.set("locality", locality.trim());
    }
    api<CoverageCheck>(`/coverage/check?${qs.toString()}`)
      .then((c) => {
        if (alive) {
          setResults(c.results ?? {});
          setError(null);
        }
      })
      .catch(() => {
        if (alive) {
          setResults({});
          setError("Couldn't check coverage — please try again.");
        }
      })
      .finally(() => {
        if (alive) setChecking(false);
      });
    return () => {
      alive = false;
    };
  }, [idsKey, locality, pin]);

  return { results, checking, error };
}

export type CoverageSummary = {
  coveredCount: number;
  /** true once verdicts exist for the current area (results non-empty). */
  hasVerdicts: boolean;
  /** every listed pro is confirmed outside the customer's area. */
  noneCover: boolean;
};

/** Rolling totals over a coverage verdict map — badge counts & the "none cover" nudge. */
export function coverageSummary(
  results: Record<string, boolean>,
  providers: { id: number }[]
): CoverageSummary {
  const coveredCount = providers.filter((p) => results[String(p.id)] === true).length;
  const hasVerdicts = Object.keys(results).length > 0;
  const noneCover = providers.length > 0 && hasVerdicts && providers.every((p) => results[String(p.id)] === false);
  return { coveredCount, hasVerdicts, noneCover };
}
