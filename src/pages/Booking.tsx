import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { api } from "../lib/api";
import { track } from "../lib/analytics";
import { fetchPayConfig, payBookingOnline } from "../lib/razorpay";
import { useAuth } from "../context/AuthContext";
import type { Availability, Booking, GeoPolygon, ServiceDetail as ServiceDetailType } from "../lib/types";
import type { LatLng, PinMapHandle } from "../components/PinMap";
import { coverageSummary, useCoverageCheck } from "../lib/coverage";
import { usePromo } from "../lib/usePromo";
import { useLocalities } from "../lib/useMeta";
import { formatINR, formatSlotDate, nextDays } from "../lib/utils";
import { Button, Spinner } from "../components/ui";
import { AddressStep, ConfirmStep, ProfessionalStep, SlotStep } from "./BookingSteps";

const STEPS = ["Professional", "Date & time", "Address", "Confirm"];

export default function Booking() {
  const { slug } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const presetProvider = params.get("provider");
  const { user } = useAuth();

  const [data, setData] = useState<ServiceDetailType | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [step, setStep] = useState(0);
  const [providerId, setProviderId] = useState<string | "any">(presetProvider || "any");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [locality, setLocality] = useState("");
  const [address, setAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [notes, setNotes] = useState("");
  const localities = useLocalities();
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "upi" | "online">("cod");
  const [payEnabled, setPayEnabled] = useState(false);
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [availLoading, setAvailLoading] = useState(false);
  const [availFailed, setAvailFailed] = useState(false);
  const [coversLocality, setCoversLocality] = useState<boolean | null>(null);
  const [pin, setPin] = useState<LatLng | null>(null);
  const [proCoverage, setProCoverage] = useState<GeoPolygon[]>([]);
  const pinHandle = useRef<PinMapHandle | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState<Booking | null>(null);

  useEffect(() => {
    if (!slug) return;
    api<ServiceDetailType>(`/services/${slug}`)
      .then(setData)
      .catch((e) => setError(e.message));
    fetchPayConfig()
      .then((c) => setPayEnabled(c.enabled))
      .catch((e) => console.error("Failed to load payment config:", e));
  }, [slug]);

  const days = useMemo(() => nextDays(7), []);
  useEffect(() => {
    if (!date && days.length) setDate(days[0].iso);
  }, [days, date]);

  // Live slot availability for the chosen professional + date, plus a warn-only
  // coverage hint: whether the pro's drawn areas include the selected locality.
  useEffect(() => {
    let cancelled = false;
    const pid = providerId && providerId !== "any" ? providerId : null;
    if (!pid || !date) {
      setBookedSlots([]);
      setAvailFailed(false);
      setAvailLoading(false);
      setCoversLocality(null);
      return;
    }
    setAvailLoading(true);
    setAvailFailed(false);
    setCoversLocality(null);
    const loc = locality.trim();
    api<Availability>(
      `/availability?providerId=${pid}&date=${date}${loc ? `&locality=${encodeURIComponent(loc)}` : ""}${
        pin ? `&lat=${pin.lat}&lng=${pin.lng}` : ""
      }`
    )
      .then((a) => {
        if (!cancelled) {
          setBookedSlots(a.booked);
          setCoversLocality(a.coversLocality ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          // Never claim "all slots free" when we couldn't actually check — the
          // server will validate at booking time (atomic slot guard) either way.
          setBookedSlots([]);
          setAvailFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setAvailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [providerId, date, locality, pin]);

  // Coverage polygons of the chosen pro — rendered on the pin map so customers
  // can see exactly where they can be served before dropping their pin.
  useEffect(() => {
    const id = providerId && providerId !== "any" ? providerId : null;
    if (!id) {
      setProCoverage([]);
      return;
    }
    let cancelled = false;
    api<{ coverage: GeoPolygon[] }>(`/coverage?providerId=${id}`)
      .then((c) => {
        if (!cancelled) setProCoverage(c.coverage ?? []);
      })
      .catch(() => {
        if (!cancelled) setProCoverage([]);
      });
    return () => {
      cancelled = true;
    };
  }, [providerId]);

  // Bulk coverage verdicts for every listed pro — badges each card on the
  // professional step once the customer has set a locality or pin.
  const coverageProviderIds = data ? data.providers.map((p) => p.id) : [];
  const { results: allCoverage } = useCoverageCheck(coverageProviderIds, locality, pin);

  // Promo code: auto-validated against the pre-discount service price as the
  // customer types (debounced). The server is the source of truth — this call
  // only previews the discount on the confirm step; booking creation re-checks.
  // A promo code may arrive from the service detail page (?promo=CODE) — the
  // debounced validation runs automatically, exactly as if typed.
  const {
    input: promoInput,
    setInput: setPromoInput,
    promo,
    error: promoError,
    checking: promoChecking,
    remove: removePromo,
  } = usePromo(data?.service?.price ?? 0, {
    initialCode: params.get("promo") ?? "",
    onApplied: (r) => track("promo_applied", { code: r.code, discount: r.discount, service: data?.service?.name }),
  });

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <p className="text-lg font-bold text-brand-950">{error}</p>
        <Button to="/services" className="mt-4" variant="outline">
          Back to services
        </Button>
      </div>
    );
  }
  if (!data) return <Spinner className="py-28" />;

  const { service, providers } = data;

  const selectedProvider =
    providerId && providerId !== "any" ? (providers.find((p) => String(p.id) === providerId) ?? null) : null;

  // Every listed pro is confirmed outside the customer's area → nudge them to
  // "Any available professional", which auto-matches someone who covers it.
  const { coveredCount, hasVerdicts, noneCover } = coverageSummary(allCoverage, providers);

  const canNext =
    (step === 0 && true) ||
    (step === 1 && !!date && !!time) ||
    (step === 2 && (locality.trim().length > 1 || pin !== null) && address.trim().length >= 8) ||
    step === 3;

  const total = service.price;
  const discount = promo?.discount ?? 0;
  const payable = Math.max(0, total - discount);

  const confirm = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await api<{ booking: Booking }>("/bookings", {
        method: "POST",
        body: {
          serviceId: service.id,
          providerId: selectedProvider?.id ?? null,
          slotDate: date,
          slotTime: time,
          locality: locality || null,
          address,
          landmark: landmark || null,
          notes: notes || null,
          paymentMethod,
          lat: pin?.lat ?? null,
          lng: pin?.lng ?? null,
          promoCode: promo?.code ?? null,
        },
      });
      track("booking_created", {
        service: service.name,
        price: payable,
        discount,
        payment_method: paymentMethod,
        promo: promo?.code ?? null,
        provider_selected: Boolean(selectedProvider),
      });
      if (paymentMethod === "online") {
        // Booking is confirmed; now collect payment via Razorpay Checkout.
        await payBookingOnline({
          bookingId: res.booking.id,
          amount: res.booking.total_price,
          prefill: {
            name: user?.name,
            email: user?.email,
            contact: user?.phone || undefined,
          },
          onPaid: async () => {
            setDone({ ...res.booking, payment_status: "paid", payment_method: "card" });
          },
          onNotPaid: () => setDone(res.booking),
        });
      } else {
        setDone(res.booking);
      }
    } catch (e) {
      setSubmitError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------- success ---------- */
  if (done) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="animate-pop rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-lift">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-9 w-9" />
          </span>
          <h1 className="mt-4 text-2xl font-extrabold text-brand-950">Booking confirmed!</h1>
          <p className="mt-1 text-sm text-slate-500">Booking ID: {done.booking_code}</p>
          <div className="mt-6 space-y-2 rounded-2xl bg-brand-50 p-5 text-left text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Service</span>
              <span className="font-semibold text-brand-950">{service.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Professional</span>
              <span className="font-semibold text-brand-950">
                {selectedProvider ? selectedProvider.name : "Best match assigned"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Slot</span>
              <span className="font-semibold text-brand-950">
                {formatSlotDate(date)} · {time}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Payment</span>
              <span
                className={`font-semibold ${done.payment_status === "paid" ? "text-emerald-700" : "text-brand-950"}`}
              >
                {done.payment_status === "paid"
                  ? "Paid online ✓"
                  : paymentMethod === "online"
                    ? "Pay after service"
                    : paymentMethod === "upi"
                      ? "UPI after service"
                      : "Cash after service"}
              </span>
            </div>
            {done.promo_code ? (
              <div className="flex justify-between">
                <span className="text-slate-500">Promo {done.promo_code}</span>
                <span className="font-semibold text-emerald-700">−{formatINR(done.discount_amount ?? 0)}</span>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-brand-900/10 pt-2">
              <span className="text-slate-500">Total</span>
              <div className="text-right">
                {(done.discount_amount ?? 0) > 0 ? (
                  <p className="text-xs font-semibold text-slate-400 line-through">
                    {formatINR(done.original_price ?? total)}
                  </p>
                ) : null}
                <span className="text-lg font-extrabold text-brand-800">{formatINR(done.total_price ?? payable)}</span>
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs text-slate-500">
            {done.payment_status === "paid" ? (
              <>
                Payment of <span className="font-bold text-emerald-700">{formatINR(done.total_price ?? payable)}</span>{" "}
                received. Our team will confirm on your phone shortly.
              </>
            ) : (
              <>
                Our team will confirm on your phone shortly. Pay by{" "}
                {paymentMethod === "upi" ? "UPI" : paymentMethod === "online" ? "cash / UPI" : "cash"} after the
                service.
              </>
            )}
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button to="/bookings" size="lg">
              View My Bookings
            </Button>
            <Button to="/services" variant="outline" size="lg">
              Book another service
            </Button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- stepper ---------- */
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to={`/service/${service.slug}`}
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition-colors hover:text-brand-800"
      >
        <ArrowLeft className="h-4 w-4" /> {service.name}
      </Link>

      {/* Stepper */}
      <ol className="mb-8 flex items-center gap-2">
        {STEPS.map((label, i) => (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-colors ${
                i < step
                  ? "bg-brand-700 text-white"
                  : i === step
                    ? "bg-amber-400 text-brand-950"
                    : "bg-brand-900/10 text-brand-900/40"
              }`}
            >
              {i < step ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span className={`hidden text-xs font-bold sm:block ${i === step ? "text-brand-950" : "text-slate-400"}`}>
              {label}
            </span>
            {i < STEPS.length - 1 ? <span className="h-px flex-1 bg-brand-900/10" /> : null}
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="rounded-3xl border border-brand-900/8 bg-white p-6 shadow-soft sm:p-8">
          {/* Step 0 — professional */}
          {step === 0 ? (
            <ProfessionalStep
              serviceName={service.name}
              providers={providers}
              providerId={providerId}
              onPick={(id) => {
                setProviderId(id);
                setTime("");
              }}
              allCoverage={allCoverage}
              hasVerdicts={hasVerdicts}
              coveredCount={coveredCount}
              noneCover={noneCover}
              selectedProvider={selectedProvider}
              coversLocality={coversLocality}
              locality={locality}
              pin={pin}
            />
          ) : null}

          {/* Step 1 — slot */}
          {step === 1 ? (
            <SlotStep
              days={days}
              date={date}
              onDate={(iso) => {
                setDate(iso);
                setTime("");
              }}
              time={time}
              onTime={setTime}
              bookedSlots={bookedSlots}
              availLoading={availLoading}
              availFailed={availFailed}
              selectedProvider={selectedProvider}
            />
          ) : null}

          {/* Step 2 — address */}
          {step === 2 ? (
            <AddressStep
              localities={localities}
              locality={locality}
              onLocality={setLocality}
              pin={pin}
              onPickPin={setPin}
              pinHandle={pinHandle}
              proCoverage={proCoverage}
              providerId={providerId}
              coversLocality={coversLocality}
              selectedProvider={selectedProvider}
              address={address}
              onAddress={setAddress}
              landmark={landmark}
              onLandmark={setLandmark}
              notes={notes}
              onNotes={setNotes}
            />
          ) : null}

          {/* Step 3 — confirm */}
          {step === 3 ? (
            <ConfirmStep
              service={service}
              selectedProvider={selectedProvider}
              date={date}
              time={time}
              address={address}
              locality={locality}
              pin={pin}
              coversLocality={coversLocality}
              landmark={landmark}
              promo={promo}
              promoInput={promoInput}
              onPromoInput={setPromoInput}
              onRemovePromo={removePromo}
              promoChecking={promoChecking}
              promoError={promoError}
              total={total}
              discount={discount}
              payable={payable}
              paymentMethod={paymentMethod}
              onPaymentMethod={setPaymentMethod}
              payEnabled={payEnabled}
              submitError={submitError}
            />
          ) : null}

          {/* Nav buttons */}
          <div className="mt-8 flex items-center justify-between border-t border-brand-900/5 pt-6">
            <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            {step < 3 ? (
              <Button onClick={() => canNext && setStep((s) => s + 1)} disabled={!canNext}>
                Continue <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={confirm} loading={submitting}>
                <CalendarCheck className="h-4 w-4" />
                {paymentMethod === "online"
                  ? `Pay & Confirm · ${formatINR(total)}`
                  : `Confirm Booking · ${formatINR(total)}`}
              </Button>
            )}
          </div>
        </div>

        {/* Summary sidebar */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-3xl border border-brand-900/8 bg-white p-5 shadow-soft">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-800 text-amber-300">
                <UserRound className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-brand-950">{user?.name}</p>
                <p className="text-xs text-slate-500">{user?.email}</p>
              </div>
            </div>
            <div className="mt-4 space-y-2 border-t border-brand-900/5 pt-4 text-xs text-slate-600">
              <p className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-brand-600" /> ~{service.duration_minutes} min visit
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-brand-600" /> Nashik, MH
              </p>
              <p className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-brand-600" /> 30-day warranty
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-brand-900/5 pt-4">
              <span className="text-sm font-bold text-brand-950">Total</span>
              <span className="text-xl font-extrabold text-brand-800">{formatINR(total)}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
