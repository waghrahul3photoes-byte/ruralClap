import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserRound,
} from "lucide-react";
import { api } from "../lib/api";
import { fetchPayConfig, payBookingOnline } from "../lib/razorpay";
import { useAuth } from "../context/AuthContext";
import type { Availability, Booking, GeoPolygon, ServiceDetail as ServiceDetailType } from "../lib/types";
import { PinMap } from "../components/PinMap";
import type { LatLng, PinMapHandle } from "../components/PinMap";
import { fmtRating, formatINR, formatSlotDate, initials, nextDays, slotDisabled, TIME_SLOTS } from "../lib/utils";
import { Button, Field, Input, Select, Spinner, Stars, Textarea } from "../components/ui";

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
  const [localities, setLocalities] = useState<string[]>([]);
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
    api<{ localities: string[] }>("/meta")
      .then((m) => setLocalities(m.localities))
      .catch((e) => console.error("Failed to load localities:", e));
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
    providerId && providerId !== "any" ? providers.find((p) => String(p.id) === providerId) : null;

  const canNext =
    (step === 0 && true) ||
    (step === 1 && !!date && !!time) ||
    (step === 2 && (locality.trim().length > 1 || pin !== null) && address.trim().length >= 8) ||
    step === 3;

  const total = service.price;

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
        },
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
            <div className="flex justify-between border-t border-brand-900/10 pt-2">
              <span className="text-slate-500">Total</span>
              <span className="text-lg font-extrabold text-brand-800">{formatINR(total)}</span>
            </div>
          </div>
          <p className="mt-4 text-xs text-slate-500">
            {done.payment_status === "paid" ? (
              <>
                Payment of <span className="font-bold text-emerald-700">{formatINR(total)}</span> received. Our team
                will confirm on your phone shortly.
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
            <div>
              <h2 className="text-xl font-extrabold text-brand-950">Choose your professional</h2>
              <p className="mt-1 text-sm text-slate-500">
                Pick a rated pro from {service.name} in Nashik, or let us assign the best match.
              </p>

              <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-brand-600 bg-brand-50 p-4 transition-all">
                <input
                  type="radio"
                  name="provider"
                  className="h-4 w-4 accent-brand-700"
                  checked={providerId === "any"}
                  onChange={() => {
                    setProviderId("any");
                    setTime("");
                  }}
                />
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-800 text-amber-300">
                  <Sparkles className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-sm font-bold text-brand-950">Any available professional</span>
                  <span className="block text-xs text-slate-500">We assign your best-matched verified pro · free</span>
                </span>
              </label>

              <div className="mt-4 space-y-3">
                {providers.map((p) => (
                  <label
                    key={p.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3 transition-all ${
                      providerId === String(p.id)
                        ? "border-brand-600 bg-brand-50/70"
                        : "border-brand-900/10 bg-white hover:border-brand-400"
                    }`}
                  >
                    <input
                      type="radio"
                      name="provider"
                      className="mt-1 h-4 w-4 shrink-0 accent-brand-700"
                      checked={providerId === String(p.id)}
                      onChange={() => {
                        setProviderId(String(p.id));
                        setTime("");
                      }}
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-xs font-extrabold text-white">
                          {initials(p.name)}
                        </span>
                        <div>
                          <p className="text-sm font-bold text-brand-950">{p.name}</p>
                          <p className="flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="h-3 w-3" /> {p.locality} · {p.experience_years} yrs exp
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        <Stars value={p.rating} />
                        <span className="font-semibold text-amber-600">{fmtRating(p.rating)}</span>
                        <span className="text-slate-400">
                          ({p.reviews_count} reviews) · {p.jobs_done.toLocaleString("en-IN")} jobs
                          {p.has_coverage && p.service_areas?.length
                            ? ` · covers ${p.service_areas.length} area${p.service_areas.length === 1 ? "" : "s"}`
                            : ""}
                        </span>
                      </div>
                    </div>
                  </label>
                ))}
                {providers.length === 0 ? (
                  <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
                    No verified professionals listed yet — choose "Any available professional" and we'll assign one from
                    our Nashik network.
                  </p>
                ) : null}
              </div>

              {selectedProvider && (locality.trim().length > 1 || pin) && coversLocality === false ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p>
                    <b>{selectedProvider.name}</b> may not serve <b>{pin ? "your pinned location" : locality}</b>. You
                    can still continue — coverage is confirmed at booking.
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Step 1 — slot */}
          {step === 1 ? (
            <div>
              <h2 className="text-xl font-extrabold text-brand-950">Pick a date & time slot</h2>
              <p className="mt-1 text-sm text-slate-500">Choose the most convenient slot for your visit.</p>

              <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
                {days.map((d) => (
                  <button
                    key={d.iso}
                    onClick={() => {
                      setDate(d.iso);
                      setTime("");
                    }}
                    className={`flex w-16 shrink-0 flex-col items-center rounded-2xl border-2 px-2 py-3 transition-all ${
                      date === d.iso
                        ? "border-brand-600 bg-brand-50"
                        : "border-brand-900/10 bg-white hover:border-brand-400"
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase text-slate-400">{d.weekday}</span>
                    <span className="mt-1 text-sm font-extrabold text-brand-950">{d.label.split(" ")[0]}</span>
                    <span className="text-[10px] font-semibold text-slate-400">{d.label.split(" ")[1]}</span>
                  </button>
                ))}
              </div>

              <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-5">
                {TIME_SLOTS.map((t) => {
                  const past = slotDisabled(date, t);
                  const booked = bookedSlots.includes(t);
                  const disabled = past || booked;
                  return (
                    <button
                      key={t}
                      disabled={disabled}
                      title={booked ? "Already booked" : past ? "Past time" : undefined}
                      onClick={() => setTime(t)}
                      className={`relative rounded-xl border-2 py-2.5 text-sm font-bold transition-all ${
                        time === t
                          ? "border-brand-600 bg-brand-800 text-white"
                          : booked
                            ? "cursor-not-allowed border-rose-200 bg-rose-50 text-rose-300"
                            : past
                              ? "cursor-not-allowed border-brand-900/5 bg-brand-900/5 text-slate-300"
                              : "border-brand-900/10 bg-white text-brand-950 hover:border-brand-500"
                      }`}
                    >
                      {t}
                      {booked ? (
                        <span className="pointer-events-none absolute inset-x-1 top-1/2 h-0.5 -translate-y-1/2 rotate-[-14deg] rounded-full bg-rose-300" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
                {availLoading ? (
                  <>
                    <Spinner className="h-3.5 w-3.5" /> Checking live availability…
                  </>
                ) : availFailed ? (
                  <span className="flex items-center gap-1.5 text-amber-700">
                    <Clock className="h-3.5 w-3.5" /> Couldn't check live availability — we'll validate your slot at
                    booking.
                  </span>
                ) : selectedProvider ? (
                  bookedSlots.length > 0 ? (
                    <>
                      <span className="inline-block h-2 w-2 rounded-sm bg-rose-400" />
                      {bookedSlots.length} slot{bookedSlots.length === 1 ? "" : "s"} already taken for{" "}
                      {selectedProvider.name.split(" ")[0]} on this date
                    </>
                  ) : (
                    <>
                      <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
                      All slots free for {selectedProvider.name.split(" ")[0]} on this date
                    </>
                  )
                ) : (
                  <>Slots shown in IST · morning & evening batches</>
                )}
              </p>
            </div>
          ) : null}

          {/* Step 2 — address */}
          {step === 2 ? (
            <div>
              <h2 className="text-xl font-extrabold text-brand-950">Service address</h2>
              <p className="mt-1 text-sm text-slate-500">Where should the professional come?</p>
              <div className="mt-6 space-y-5">
                <Field label="Locality in Nashik">
                  <Select value={locality} onChange={(e) => setLocality(e.target.value)}>
                    <option value="">Select locality…</option>
                    {localities.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Pin your exact location (recommended)"
                  hint="Drop a pin so coverage is checked against your exact address — not just the locality centre."
                >
                  <PinMap value={pin} onPick={setPin} coverage={proCoverage} handleRef={pinHandle} />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {pin ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 font-mono text-[11px] font-bold text-rose-700">
                          <MapPin className="h-3 w-3" /> {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
                        </span>
                        <button
                          type="button"
                          onClick={() => pinHandle.current?.clear()}
                          className="text-xs font-bold text-brand-700 underline-offset-2 hover:underline"
                        >
                          Clear pin
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-slate-400">
                        {proCoverage.length > 0
                          ? "The green area is this professional's coverage — click inside it to pin your spot."
                          : "Click the map to drop a pin — coverage is checked against it."}
                      </span>
                    )}
                  </div>
                </Field>
                {providerId !== "any" && (locality.trim().length > 1 || pin) && coversLocality === false ? (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <p>
                      <b>{selectedProvider?.name}</b> may not serve <b>{pin ? "your pinned location" : locality}</b>.
                      You can still try to book — if it falls outside his coverage, the booking will be declined.
                    </p>
                  </div>
                ) : null}
                {providerId === "any" && (locality.trim().length > 1 || pin) ? (
                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <p>
                      We'll assign a professional who covers <b>{pin ? "your exact location" : locality}</b>.
                    </p>
                  </div>
                ) : null}
                <Field label="Flat / house no. & street" hint="e.g. Flat 302, Sai Residency, College Road">
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Full address with street"
                  />
                </Field>
                <Field label="Landmark (optional)">
                  <Input
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    placeholder="Near XYZ hospital / temple"
                  />
                </Field>
                <Field label="Notes for the professional (optional)">
                  <Textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Gate code, parking, specific requirements…"
                  />
                </Field>
              </div>
            </div>
          ) : null}

          {/* Step 3 — confirm */}
          {step === 3 ? (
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
                  <Row
                    label="Coverage"
                    value={pin ? "May not serve your pinned location" : `May not serve ${locality}`}
                  />
                ) : null}
                {landmark ? <Row label="Landmark" value={landmark} /> : null}
                <div className="flex items-center justify-between border-t border-brand-900/10 pt-3">
                  <span className="font-bold text-brand-950">Total</span>
                  <span className="text-xl font-extrabold text-brand-800">{formatINR(total)}</span>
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
                          onChange={() => setPaymentMethod(m.id as "cod" | "upi" | "online")}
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="text-right font-semibold text-brand-950">{value}</span>
    </div>
  );
}
