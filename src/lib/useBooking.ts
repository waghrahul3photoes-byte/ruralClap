import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { api } from "./api";
import { track } from "./analytics";
import { fetchPayConfig, payBookingOnline } from "./razorpay";
import { useAuth } from "../context/AuthContext";
import type { Availability, Booking, GeoPolygon, PromoValidate, SavedAddress, ServiceDetail } from "./types";
import type { LatLng, PinMapHandle } from "../components/PinMap";
import { coverageSummary, useCoverageCheck } from "./coverage";
import { usePromo } from "./usePromo";
import { useLocalities } from "./useMeta";
import { nextDays } from "./utils";
import type { DayOption } from "./utils";

export type PaymentMethod = "cod" | "upi" | "online";

/**
 * The booking wizard's state machine — service/pay-config fetch, step
 * navigation, live slot availability, coverage verdicts, promo validation and
 * the final booking + online-payment submission. The page renders the four
 * step components on top of this state.
 */
export function useBooking(opts: { slug: string; presetProvider: string | null; promoParam: string }) {
  const { user } = useAuth();
  const [data, setData] = useState<ServiceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [step, setStep] = useState(0);
  const [providerId, setProviderId] = useState<string | "any">(opts.presetProvider || "any");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [locality, setLocality] = useState("");
  const [address, setAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [notes, setNotes] = useState("");
  const localities = useLocalities();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cod");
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

  // Saved-address presets: autofill chips on the address step. Failures to
  // load fall back to no presets — the wizard must never be blocked by this.
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);

  useEffect(() => {
    if (!opts.slug) return;
    api<ServiceDetail>(`/services/${opts.slug}`)
      .then(setData)
      .catch((e) => setError(e.message));
    fetchPayConfig()
      .then((c) => setPayEnabled(c.enabled))
      .catch((e) => console.error("Failed to load payment config:", e));
  }, [opts.slug]);

  const days: DayOption[] = useMemo(() => nextDays(7), []);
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

  // Load the customer's saved-address presets once.
  useEffect(() => {
    let cancelled = false;
    api<SavedAddress[]>("/addresses")
      .then((list) => {
        if (!cancelled) setSavedAddresses(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setSavedAddresses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [opts.slug]);

  // Autofill the address step from a saved preset (locality + address +
  // landmark + pin all at once). The existing coverage warnings re-run
  // automatically since they derive from locality/pin.
  const applyAddress = (sa: SavedAddress) => {
    if (sa.locality) setLocality(sa.locality);
    setAddress(sa.address);
    setLandmark(sa.landmark ?? "");
    if (sa.lat != null && sa.lng != null) setPin({ lat: sa.lat, lng: sa.lng });
    setAddressError(null);
  };

  // Save the current form as a new preset; the server enforces the cap.
  const saveAddress = async (label: string) => {
    setSavingAddress(true);
    setAddressError(null);
    try {
      const res = await api<{ address: SavedAddress }>("/addresses", {
        method: "POST",
        body: {
          label,
          locality: locality || null,
          address,
          landmark: landmark || null,
          lat: pin?.lat ?? null,
          lng: pin?.lng ?? null,
        },
      });
      setSavedAddresses((prev) => [res.address, ...prev]);
    } catch (e) {
      setAddressError((e as Error).message);
    } finally {
      setSavingAddress(false);
    }
  };

  const deleteAddress = async (id: number) => {
    setAddressError(null);
    try {
      await api(`/addresses/${id}`, { method: "DELETE" });
      setSavedAddresses((prev) => prev.filter((a) => a.id !== id));
    } catch (e) {
      setAddressError((e as Error).message);
    }
  };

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
    initialCode: opts.promoParam,
    onApplied: (r) => track("promo_applied", { code: r.code, discount: r.discount, service: data?.service?.name }),
  });

  const selectedProvider =
    providerId && providerId !== "any" ? (data?.providers.find((p) => String(p.id) === providerId) ?? null) : null;

  // Every listed pro is confirmed outside the customer's area → nudge them to
  // "Any available professional", which auto-matches someone who covers it.
  const { coveredCount, hasVerdicts, noneCover } = coverageSummary(allCoverage, data?.providers ?? []);

  const canNext =
    (step === 0 && true) ||
    (step === 1 && !!date && !!time) ||
    (step === 2 && (locality.trim().length > 1 || pin !== null) && address.trim().length >= 8) ||
    step === 3;

  const total = data?.service?.price ?? 0;
  const discount = promo?.discount ?? 0;
  const payable = Math.max(0, total - discount);

  const confirm = async () => {
    if (!data) return;
    const { service } = data;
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

  return {
    data,
    error,
    step,
    setStep: setStep as Dispatch<SetStateAction<number>>,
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
    pinHandle: pinHandle as RefObject<PinMapHandle | null>,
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
  };
}

export type UseBookingResult = ReturnType<typeof useBooking>;
export type { PromoValidate };
