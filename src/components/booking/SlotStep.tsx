import { Clock } from "lucide-react";
import { slotDisabled, TIME_SLOTS } from "../../lib/utils";
import { Spinner } from "../ui";
import type { BookingProvider } from "./types";

/* Step 1 — date & time slot */
export function SlotStep({
  days,
  date,
  onDate,
  time,
  onTime,
  bookedSlots,
  availLoading,
  availFailed,
  selectedProvider,
}: {
  days: { iso: string; weekday: string; label: string }[];
  date: string;
  onDate: (iso: string) => void;
  time: string;
  onTime: (t: string) => void;
  bookedSlots: string[];
  availLoading: boolean;
  availFailed: boolean;
  selectedProvider: BookingProvider | null;
}) {
  return (
    <div>
      <h2 className="text-xl font-extrabold text-brand-950">Pick a date & time slot</h2>
      <p className="mt-1 text-sm text-slate-500">Choose the most convenient slot for your visit.</p>

      <div className="no-scrollbar mt-5 flex gap-2 overflow-x-auto pb-1">
        {days.map((d) => (
          <button
            key={d.iso}
            onClick={() => onDate(d.iso)}
            className={`flex w-16 shrink-0 flex-col items-center rounded-2xl border-2 px-2 py-3 transition-all ${
              date === d.iso ? "border-brand-600 bg-brand-50" : "border-brand-900/10 bg-white hover:border-brand-400"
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
              onClick={() => onTime(t)}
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
            <Clock className="h-3.5 w-3.5" /> Couldn't check live availability — we'll validate your slot at booking.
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
  );
}
