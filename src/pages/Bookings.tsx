import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, CalendarX2, CreditCard, MapPin, RotateCcw, ShieldCheck, Star, UserRound } from "lucide-react";
import { api } from "../lib/api";
import { payBookingOnline } from "../lib/razorpay";
import { useAuth } from "../context/AuthContext";
import type { Booking } from "../lib/types";
import { BOOKING_STATUSES } from "../lib/constants";
import { fmtRating, formatINR, formatSlotDate, timeAgo } from "../lib/utils";
import { Badge, Button, ConfirmDialog, EmptyState, RatingPicker, Spinner } from "../components/ui";
import { useToast } from "../components/Toast";

export default function Bookings() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reviewFor, setReviewFor] = useState<Booking | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setBookings(await api<Booking[]>("/bookings"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const cancel = async (b: Booking) => {
    setCancelTarget(null);
    setBusyId(b.id);
    try {
      await api(`/bookings/${b.id}/cancel`, { method: "POST" });
      await load();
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
        onPaid: async () => {
          await load();
        },
        onNotPaid: () => {},
      });
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusyId(null);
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
      await load();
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
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-10 w-10" />}
          title="No bookings yet"
          desc="Book your first home service and it will show up here."
        />
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const st = BOOKING_STATUSES[b.status] || BOOKING_STATUSES.confirmed;
            return (
              <div key={b.id} className="rounded-3xl border border-brand-900/8 bg-white p-5 shadow-soft sm:p-6">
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
                    <Badge className={st.className}>{st.label}</Badge>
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

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-brand-900/5 pt-4">
                  <p className="text-lg font-extrabold text-brand-800">{formatINR(b.total_price)}</p>
                  <div className="flex flex-wrap gap-2">
                    {b.payment_method === "card" && b.payment_status === "pending" && b.status === "confirmed" ? (
                      <Button size="sm" loading={busyId === b.id} onClick={() => payNow(b)}>
                        <CreditCard className="h-4 w-4" /> Pay now
                      </Button>
                    ) : null}
                    {b.status === "confirmed" ? (
                      <Button variant="outline" size="sm" loading={busyId === b.id} onClick={() => setCancelTarget(b)}>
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
      )}

      {/* Review modal */}
      {reviewFor ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/50 p-4 backdrop-blur-sm"
          onClick={() => setReviewFor(null)}
        >
          <div
            className="w-full max-w-md animate-pop rounded-3xl bg-white p-6 shadow-lift"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-extrabold text-brand-950">Rate your service</h3>
            <p className="mt-1 text-sm text-slate-500">
              {reviewFor.service_name} · {reviewFor.provider_name ?? "Professional"}
            </p>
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
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setReviewFor(null)}>
                Cancel
              </Button>
              <Button onClick={submitReview}>Submit review</Button>
            </div>
          </div>
        </div>
      ) : null}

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
