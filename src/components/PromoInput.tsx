import { Tag } from "lucide-react";
import type { ReactNode } from "react";
import type { PromoValidate } from "../lib/types";
import { formatINR } from "../lib/utils";
import { Button, Input, Spinner } from "./ui";

/**
 * Promo-code entry block (label row + input + remove/checking + feedback),
 * shared by the service detail booking card and the booking confirm step so
 * the apply UX stays identical everywhere a promo can be entered.
 */
export function PromoInput({
  promo,
  input,
  onInput,
  onRemove,
  checking,
  error,
  appliedHint,
}: {
  promo: PromoValidate | null;
  input: string;
  onInput: (v: string) => void;
  onRemove: () => void;
  checking: boolean;
  error: string | null;
  /** Success message shown under the input once a code validates. */
  appliedHint?: ReactNode;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-brand-900">Promo code</span>
        {promo ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">
            <Tag className="h-3 w-3" /> {promo.code} · −{formatINR(promo.discount)}
          </span>
        ) : (
          <span className="text-xs text-slate-400">Optional</span>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Input
          value={input}
          onChange={(e) => onInput(e.target.value.toUpperCase())}
          placeholder="e.g. RC10"
          className="flex-1"
          disabled={promo !== null}
        />
        {promo ? (
          <Button variant="ghost" onClick={onRemove}>
            Remove
          </Button>
        ) : checking ? (
          <Spinner className="h-5 w-5 text-brand-600" />
        ) : null}
      </div>
      {error ? <p className="mt-1.5 text-xs font-semibold text-rose-600">{error}</p> : null}
      {promo ? (
        <p className="mt-1.5 text-xs font-semibold text-emerald-700">
          {appliedHint ?? "Applied — the discount carries into your booking automatically."}
        </p>
      ) : null}
    </>
  );
}
