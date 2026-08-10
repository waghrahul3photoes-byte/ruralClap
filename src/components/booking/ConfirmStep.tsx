import { Banknote, CreditCard, ShieldCheck, Smartphone } from "lucide-react";
import type { PromoValidate } from "../../lib/types";
import type { LatLng } from "../PinMap";
import { fmtRating, formatINR, formatSlotDate } from "../../lib/utils";
import { PromoInput } from "../PromoInput";
import type { BookingProvider, BookingService } from "./types";

/* Step 3 — review, promo code, payment method & confirm */
export function ConfirmStep({
  service,
  selectedProvider,
  date,
  time,
  address,
  locality,
  pin,
  coversLocality,
  landmark,
  promo,
  promoInput,
  onPromoInput,
  onRemovePromo,
  promoChecking,
  promoError,
  total,
  discount,
  payable,
  paymentMethod,
  onPaymentMethod,
  payEnabled,
  submitError,
}: {
  service: BookingService;
  selectedProvider: BookingProvider | null;
  date: string;
  time: string;
  address: string;
  locality: string;
  pin: LatLng | null;
  coversLocality: boolean | null;
  landmark: string;
  promo: PromoValidate | null;
  promoInput: string;
  onPromoInput: (v: string) => void;
  onRemovePromo: () => void;
  promoChecking: boolean;
  promoError: string | null;
  total: number;
  discount: number;
  payable: number;
  paymentMethod: "cod" | "upi" | "online";
  onPaymentMethod: (m: "cod" | "upi" | "online") => void;
  payEnabled: boolean;
  submitError: string | null;
}) {
  const appliedHint = promo
    ? `${promo.kind === "flat" ? `₹${promo.value} off` : `${promo.value}% off`} this booking — applied automatically.`
    : undefined;
  return (
    <div>
      <h2 className="text-xl font-extrabold text-brand-950">Review & confirm</h2>
      <p className="mt-1 text-sm text-slate-500">One last look before we confirm your booking.</p>
      <div className="mt-6 space-y-3 rounded-2xl bg-brand-50 p-5 text-sm">
        <Row label="Service" value={service.name} />
        <Row
          label="Professional"
          value={
            selectedProvider
              ? `${selectedProvider.name} · ★ ${fmtRating(selectedProvider.rating)}`
              : "Best match (assigned)"
          }
        />
        <Row label="Slot" value={`${formatSlotDate(date)} · ${time}`} />
        <Row
          label="Address"
          value={`${address}${locality ? `, ${locality}` : ""}${pin ? ` (${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)})` : ""}`}
        />
        {coversLocality === false ? (
          <Row label="Coverage" value={pin ? "May not serve your pinned location" : `May not serve ${locality}`} />
        ) : null}
        {landmark ? <Row label="Landmark" value={landmark} /> : null}
        <div className="border-t border-brand-900/10 pt-3">
          <PromoInput
            promo={promo}
            input={promoInput}
            onInput={onPromoInput}
            onRemove={onRemovePromo}
            checking={promoChecking}
            error={promoError}
            appliedHint={appliedHint}
          />
        </div>
        <div className="flex items-center justify-between border-t border-brand-900/10 pt-3">
          <span className="font-bold text-brand-950">Total</span>
          <div className="text-right">
            {discount > 0 ? (
              <p className="text-sm font-semibold text-slate-400 line-through">{formatINR(total)}</p>
            ) : null}
            <span className="text-xl font-extrabold text-brand-800">{formatINR(payable)}</span>
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-emerald-700">
          <ShieldCheck className="h-4 w-4" />{" "}
          {paymentMethod === "online"
            ? "Pay securely online via UPI / card / netbanking · free cancellation up to 2h before slot"
            : "Pay after service · free cancellation up to 2h before slot"}
        </p>
      </div>

      <div className="mt-5">
        <p className="mb-2 text-sm font-bold text-brand-900">How would you like to pay?</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            {
              id: "online",
              label: "Pay online",
              desc: "UPI · card · netbanking",
              icon: <CreditCard className="h-4 w-4" />,
              highlight: true,
            },
            {
              id: "cod",
              label: "Cash",
              desc: "Pay the pro after service",
              icon: <Banknote className="h-4 w-4" />,
              highlight: false,
            },
            {
              id: "upi",
              label: "UPI",
              desc: "Pay via UPI app after service",
              icon: <Smartphone className="h-4 w-4" />,
              highlight: false,
            },
          ]
            .filter((m) => m.id !== "online" || payEnabled)
            .map((m) => (
              <label
                key={m.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-2xl border-2 p-3.5 transition-all ${
                  paymentMethod === m.id
                    ? "border-brand-600 bg-brand-50"
                    : m.highlight
                      ? "border-dashed border-amber-400 bg-amber-50/40 hover:border-amber-500"
                      : "border-brand-900/10 bg-white hover:border-brand-400"
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-brand-700"
                  checked={paymentMethod === m.id}
                  onChange={() => onPaymentMethod(m.id as "cod" | "upi" | "online")}
                />
                <span>
                  <span className="flex items-center gap-1.5 text-sm font-bold text-brand-950">
                    {m.icon} {m.label}
                    {m.highlight ? (
                      <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-brand-950">
                        New
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">{m.desc}</span>
                </span>
              </label>
            ))}
        </div>
        {!payEnabled ? (
          <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-xs text-slate-500">
            <CreditCard className="h-3.5 w-3.5 shrink-0 text-brand-600" />
            Online payments are being switched on — for now, pay after the service.
          </p>
        ) : null}
      </div>
      {submitError ? (
        <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{submitError}</p>
      ) : null}
    </div>
  );
}

/* Summary row used on the confirm step */
export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="text-right font-semibold text-brand-950">{value}</span>
    </div>
  );
}
