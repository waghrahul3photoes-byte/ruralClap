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
import { useAuth } from "../context/AuthContext";
import { useBooking } from "../lib/useBooking";
import { formatINR, formatSlotDate } from "../lib/utils";
import { Button, Spinner } from "../components/ui";
import { AddressStep, ConfirmStep, ProfessionalStep, SlotStep } from "./BookingSteps";

const STEPS = ["Professional", "Date & time", "Address", "Confirm"];

export default function Booking() {
  const { slug } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();

  const {
    data,
    error,
    step,
    setStep,
    providerId,
    setProviderId,
    date,
    setDate,
    time,
    setTime,
    locality,
    setLocality,
    address,
    setAddress,
    landmark,
    setLandmark,
    notes,
    setNotes,
    localities,
    paymentMethod,
    setPaymentMethod,
    payEnabled,
    bookedSlots,
    availLoading,
    availFailed,
    coversLocality,
    pin,
    setPin,
    proCoverage,
    pinHandle,
    submitting,
    submitError,
    done,
    days,
    selectedProvider,
    allCoverage,
    coveredCount,
    hasVerdicts,
    noneCover,
    canNext,
    total,
    discount,
    payable,
    promo,
    promoInput,
    setPromoInput,
    removePromo,
    promoChecking,
    promoError,
    confirm,
    savedAddresses,
    savingAddress,
    addressError,
    applyAddress,
    saveAddress,
    deleteAddress,
  } = useBooking({ slug: slug ?? "", presetProvider: params.get("provider"), promoParam: params.get("promo") ?? "" });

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
              savedAddresses={savedAddresses}
              addressError={addressError}
              savingAddress={savingAddress}
              onApplyAddress={applyAddress}
              onSaveAddress={saveAddress}
              onDeleteAddress={deleteAddress}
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
