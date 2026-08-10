import { useEffect, useState } from "react";
import { api } from "./api";
import type { PromoValidate } from "./types";

/**
 * Debounced promo-code validation against a pre-discount amount. The server
 * remains the source of truth — this only previews the discount; the booking
 * creation endpoint re-checks. A code may arrive pre-filled from a URL
 * (?promo=CODE) — it validates automatically exactly as if typed.
 */
export function usePromo(
  amount: number,
  opts?: { initialCode?: string; onApplied?: (promo: PromoValidate) => void }
): {
  input: string;
  setInput: (v: string) => void;
  promo: PromoValidate | null;
  error: string | null;
  checking: boolean;
  remove: () => void;
} {
  const [input, setInput] = useState(opts?.initialCode ?? "");
  const [promo, setPromo] = useState<PromoValidate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const raw = input.trim();
    setError(null);
    if (raw.length < 2 || amount <= 0) {
      setPromo(null);
      setChecking(false);
      return;
    }
    let alive = true;
    const t = window.setTimeout(() => {
      setChecking(true);
      api<PromoValidate>("/promos/validate", { method: "POST", body: { code: raw, amount } })
        .then((r) => {
          if (alive) {
            setPromo(r);
            opts?.onApplied?.(r);
          }
        })
        .catch((e) => {
          if (alive) {
            setPromo(null);
            setError((e as Error).message);
          }
        })
        .finally(() => {
          if (alive) setChecking(false);
        });
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, amount]);

  const remove = () => {
    setPromo(null);
    setInput("");
  };

  return { input, setInput, promo, error, checking, remove };
}
