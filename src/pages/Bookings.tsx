import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CalendarCheck,
  CalendarX2,
  CreditCard,
  KeyRound,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Star,
  UserRound,
} from "lucide-react";
import { api } from "../lib/api";
import { payBookingOnline } from "../lib/razorpay";
import { useAuth } from "../context/AuthContext";
import type { Booking } from "../lib/types";
import { fmtRating, formatINR, formatSlotDate, timeAgo } from "../lib/utils";
import { Badge, Button, ConfirmDialog, EmptyState, Modal, RatingPicker, Spinner } from "../components/ui";
import { useToast } from "../components/Toast";
import { Pagination, StatusBadge, usePaged } from "./dashboard-shared";
import { useFetch } from "../lib/useFetch";

const PAGE_SIZE = 8;

export default function Bookings() {
  const { user } = useAuth();
  const { notify } = useToast();
  const { data: bookings, loading, error, refetch } = useFetch<Booking[]>("/bookings");
  const bookingsList = useMemo(() => bookings ?? [], [bookings]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reviewFor, setReviewFor] = useState<Booking | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  // Arrival verification — the customer confirms the pro is at the door with
  // the 6-digit SMS code issued when the pro started the visit.
  const [arrivalFor, setArrivalFor] = useState<Booking | null>(null);
  const [arrivalCode, setArrivalCode] = useState("");
  const [arrivalError, setArrivalError] = useState<string | null>(null);
  const [arrivalBusy, setArrivalBusy] = useState<number | null>(null);
  const [resendId, setResendId] = useState<number | null>(null);

  // Jump-in target from the notification centre (?focus=<booking id>).
  const [focusId, setFocusId] = useState<number | null>(() => {
    const raw = new URLSearchParams(window.location.search).get("focus");
    const n = raw ? Number(raw) : NaN;
    return Number.isInteger(n) && n > 0 ? n : null;
  });
  const [, setSearchParams] = useSearchParams();

  const { page, pageCount, go, slice } = usePaged(bookingsList.length, PAGE_SIZE);
  const visible = slice(bookingsList);

  // If a ?focus= booking sits on a later page, jump to that page first so the
  // scroll-into-view below can actually find it.
  const focusPage = useMemo(() => {
    if (focusId == null) return null;
    const idx = bookingsList.findIndex((b) => b.id === focusId);
    return idx < 0 ? null : Math.floor(idx / PAGE_SIZE) + 1;
  }, [focusId, bookingsList]);

  useEffect(() => {
    if (focusPage != null) go(focusPage);
  }, [focusPage, go]);

  // One-time jump: scroll the focused booking into view and highlight it for a
  // moment, then drop both the URL param and the highlight so later reloads
  // (e.g. after paying) never yank the user back.
  useEffect(() => {
    if (focusId == null || focusPage == null || page !== focusPage) return;
    document.getElementById(`booking-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setSearchParams({}, { replace: true });
    const t = window.setTimeout(() => setFocusId(null), 3000);
    return () => window.clearTimeout(t);
  }, [focusId, focusPage, page, setSearchParams]);

  const cancel = async (b: Booking) => {
    setCancelTarget(null);
    setBusyId(b.id);
    try {
      await api(`/bookings/${b.id}/cancel`, { method: "POST" });
      refetch();
      notify(`Booking ${b.booking_code} cancelled.`, "success");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const payNow = async (b: Booking) => {
    setBusyId(b.id);
    try {
      await payBookingOnline({
        bookingId: b.id,
        amount: b.total_price,
        prefill: { name: user?.name, email: user?.email, contact: user?.phone || undefined },
        onPaid: () => {
          refetch();
        },
        onNotPaid: () => {},
      });
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const confirmArrival = async () => {
    if (!arrivalFor) return;
    setArrivalBusy(arrivalFor.id);
    setArrivalError(null);
    try {
      await api(`/bookings/${arrivalFor.id}/confirm-arrival`, {
        method: "POST",
        body: { code: arrivalCode.trim() },
      });
      setArrivalFor(null);
      setArrivalCode("");
      refetch();
      notify(`Arrival verified — ${arrivalFor.provider_name ?? "your professional"} is at your door.`, "success");
    } catch (e) {
      setArrivalError((e as Error).message);
    } finally {
      setArrivalBusy(null);
    }
  };

  const resendArrivalCode = async (b: Booking) => {
    setResendId(b.id);
    try {
      await api(`/bookings/${b.id}/arrival-otp`, { method: "POST" });
      refetch();
      notify("A fresh code is on its way to your phone.", "success");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setResendId(null);
    }
  };

  const submitReview = async () => {
    if (!reviewFor) return;
    setReviewError(null);
    try {
      await api(`/bookings/${reviewFor.id}/review`, {
        method: "POST",
        body: { rating, comment },
      });
      setReviewFor(null);
      setRating(5);
      setComment("");
      refetch();
    } catch (e) {
      setReviewError((e as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-600">My bookings</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-brand-950">Your services</h1>
        <p className="mt-2 text-sm text-slate-600">Track, manage and review all your ruralClap bookings.</p>
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <EmptyState icon={<CalendarX2 className="h-10 w-10" />} title="Could not load bookings" desc={error} />
      ) : bookingsList.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-10 w-10" />}
          title="No bookings yet"
          desc="Book your first home service and it will show up here."
        />
      ) : (
        <>
          <div className="space-y-4">
            {visible.map((b) => {
              return (
                <div
                  key={b.id}
                  id={`booking-${b.id}`}
                  className={`rounded-3xl border bg-white p-5 shadow-soft transition-all scroll-mt-24 sm:p-6 ${
                    b.id === focusId ? "border-brand-500 ring-2 ring-brand-500/40" : "border-brand-900/8"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-800 text-amber-300">
                        <CalendarCheck className="h-5 w-5" />
                      </span>
                      <div>
                        <Link
                          to={`/service/${b.service_slug}`}
                          className="text-[15px] font-bold text-brand-950 transition-colors hover:text-brand-700"
                        >
                          {b.service_name}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {b.booking_code} · booked {timeAgo(b.created_at)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {b.payment_status === "paid" ? (
                        <Badge className="bg-emerald-100 text-emerald-700">
                          <ShieldCheck className="h-3 w-3" /> Paid
                        </Badge>
                      ) : b.payment_status === "refunded" ? (
                        <Badge className="bg-slate-200 text-slate-600">
                          <RotateCcw className="h-3 w-3" /> Refunded
                        </Badge>
                      ) : b.payment_method === "card" && b.payment_status === "pending" && b.status === "confirmed" ? (
                        <Badge className="bg-amber-100 text-amber-800">
                          <CreditCard className="h-3 w-3" /> Awaiting payment
                        </Badge>
                      ) : null}
                      <StatusBadge status={b.status} />
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                    <div className="flex items-center gap-2 text-slate-600">
                      <CalendarCheck className="h-4 w-4 shrink-0 text-brand-600" />
                      <span>
                        {formatSlotDate(b.slot_date)} · {b.slot_time}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <MapPin className="h-4 w-4 shrink-0 text-brand-600" />
                      <span className="truncate">
                        {b.address}
                        {b.locality ? `, ${b.locality}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <UserRound className="h-4 w-4 shrink-0 text-brand-600" />
                      <span>
                        {b.provider_name ? (
                          <>
                            {b.provider_name}
                            {b.provider_rating ? (
                              <span className="ml-1.5 font-semibold text-amber-600">
                                ★ {fmtRating(b.provider_rating)}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          "Best match (assigning…)"
                        )}
                      </span>
                    </div>
                  </div>

                  {b.status === "in_progress" && !b.arrival_verified_at ? (
                    <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-amber-600" />
                        <p className="text-sm font-bold text-brand-950">
                          {b.provider_name ?? "Your professional"} is at your door
                        </p>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Confirm it's the right person — enter the 6-digit code from the SMS we sent you.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            setArrivalFor(b);
                            setArrivalCode("");
                            setArrivalError(null);
                          }}
                        >
                          <KeyRound className="h-4 w-4" /> Enter code
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={resendId === b.id}
                          onClick={() => resendArrivalCode(b)}
                        >
                          Resend code
                        </Button>
                      </div>
                    </div>
                  ) : b.status === "in_progress" && b.arrival_verified_at ? (
                    <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                      <ShieldCheck className="h-4 w-4" /> Arrival verified — {b.provider_name ?? "your professional"} is
                      at your door ✓
                    </div>
                  ) : null}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-brand-900/5 pt-4">
                    <div>
                      {b.original_price && b.discount_amount ? (
                        <p className="text-xs font-semibold text-slate-400 line-through">
                          {formatINR(b.original_price)}
                        </p>
                      ) : null}
                      <p className="text-lg font-extrabold text-brand-800">{formatINR(b.total_price)}</p>
                      {b.promo_code ? (
                        <p className="text-xs font-bold text-emerald-700">
                          Promo {b.promo_code} · −{formatINR(b.discount_amount ?? 0)}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {b.payment_method === "card" && b.payment_status === "pending" && b.status === "confirmed" ? (
                        <Button size="sm" loading={busyId === b.id} onClick={() => payNow(b)}>
                          <CreditCard className="h-4 w-4" /> Pay now
                        </Button>
                      ) : null}
                      {b.status === "confirmed" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          loading={busyId === b.id}
                          onClick={() => setCancelTarget(b)}
                        >
                          <CalendarX2 className="h-4 w-4" /> Cancel
                        </Button>
                      ) : null}
                      {b.status === "completed" && !b.reviewed ? (
                        <Button size="sm" onClick={() => setReviewFor(b)}>
                          <Star className="h-4 w-4" /> Rate service
                        </Button>
                      ) : null}
                      {b.status === "completed" && b.reviewed ? (
                        <Badge className="bg-emerald-100 text-emerald-700">
                          <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" /> Reviewed
                        </Badge>
                      ) : null}
                      <Button variant="ghost" size="sm" to={`/service/${b.service_slug}`}>
                        Rebook
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {pageCount > 1 ? (
            <div className="mt-4 overflow-hidden rounded-2xl border border-brand-900/10 bg-white shadow-sm">
              <Pagination
                page={page}
                pageCount={pageCount}
                total={bookingsList.length}
                pageSize={PAGE_SIZE}
                onPage={go}
              />
            </div>
          ) : null}
        </>
      )}

      {/* Review modal */}
      <Modal
        open={reviewFor !== null}
        title={
          <div>
            <h3 className="text-lg font-extrabold text-brand-950">Rate your service</h3>
            <p className="mt-1 text-sm text-slate-500">
              {reviewFor ? `${reviewFor.service_name} · ${reviewFor.provider_name ?? "Professional"}` : ""}
            </p>
          </div>
        }
        onClose={() => setReviewFor(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReviewFor(null)}>
              Cancel
            </Button>
            <Button onClick={submitReview}>Submit review</Button>
          </>
        }
      >
        {reviewFor ? (
          <>
            <div className="mt-5 flex justify-center">
              <RatingPicker value={rating} onChange={setRating} />
            </div>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="How was the service? (optional)"
              className="mt-4 min-h-[90px] w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
            />
            {reviewError ? (
              <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{reviewError}</p>
            ) : null}
          </>
        ) : null}
      </Modal>

      {/* Arrival verification modal */}
      <Modal
        open={arrivalFor !== null}
        title={
          <div>
            <h3 className="text-lg font-extrabold text-brand-950">Confirm arrival</h3>
            <p className="mt-1 text-sm text-slate-500">
              {arrivalFor ? `${arrivalFor.provider_name ?? "Your professional"} · ${arrivalFor.service_name}` : ""}
            </p>
          </div>
        }
        onClose={() => setArrivalFor(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setArrivalFor(null)}>
              Cancel
            </Button>
            <Button
              onClick={confirmArrival}
              loading={arrivalBusy === arrivalFor?.id}
              disabled={arrivalCode.trim().length !== 6}
            >
              <ShieldCheck className="h-4 w-4" /> Confirm arrival
            </Button>
          </>
        }
      >
        <p className="mt-5 text-sm text-slate-600">
          Enter the 6-digit code we sent to your phone by SMS — the pro's app never shows it.
        </p>
        <input
          value={arrivalCode}
          onChange={(e) => setArrivalCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoFocus
          maxLength={6}
          placeholder="••••••"
          className="mt-4 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.4em] text-brand-950 outline-none transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
        />
        {arrivalError ? (
          <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{arrivalError}</p>
        ) : null}
        <p className="mt-3 text-xs text-slate-400">
          Codes expire after 10 minutes — tap Resend on the booking if needed.
        </p>
      </Modal>

      {/* Cancel confirmation */}
      <ConfirmDialog
        open={cancelTarget !== null}
        title="Cancel this booking?"
        message={`Booking ${cancelTarget?.booking_code ?? ""}${cancelTarget ? ` on ${formatSlotDate(cancelTarget.slot_date)} at ${cancelTarget.slot_time}` : ""} will be cancelled. This can't be undone.`}
        confirmLabel="Cancel booking"
        loading={busyId === cancelTarget?.id}
        onConfirm={() => cancelTarget && cancel(cancelTarget)}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
