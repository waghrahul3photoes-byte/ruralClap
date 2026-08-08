import { CheckCircle2, UserRound } from "lucide-react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { Button, EmptyState, Field, Input, Textarea } from "../../components/ui";
import { WEEKDAYS } from "./shared";
import type { ProProfileForm } from "./shared";

/* ---------- pro profile & settings ---------- */

export default function ProProfile({
  form,
  openForm,
  onChange,
  onToggleDay,
  onSave,
  saving,
  saved,
}: {
  form: ProProfileForm | null;
  openForm: () => void;
  onChange: Dispatch<SetStateAction<ProProfileForm | null>>;
  onToggleDay: (d: string) => void;
  onSave: (e: FormEvent) => void;
  saving: boolean;
  saved: boolean;
}) {
  if (!form) {
    return (
      <EmptyState
        icon={<UserRound className="h-10 w-10" />}
        title="Manage your profile"
        desc="Update your bio, working hours and contact details — they're shown to customers."
      >
        <Button size="sm" onClick={openForm} className="mt-2">
          <UserRound className="h-4 w-4" /> Edit profile
        </Button>
      </EmptyState>
    );
  }
  return (
    <form onSubmit={onSave} className="space-y-6">
      <div className="rounded-2xl border border-brand-900/8 bg-white p-6 shadow-soft">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
          <UserRound className="h-5 w-5 text-brand-700" /> Profile details
        </h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field label="Short bio">
            <Textarea
              value={form.bio}
              onChange={(e) => onChange({ ...form, bio: e.target.value })}
              placeholder="e.g. Licensed electrician with 9+ years in residential wiring…"
            />
          </Field>
          <div className="space-y-5">
            <Field label="Locality (Nashik)">
              <Input
                value={form.locality}
                onChange={(e) => onChange({ ...form, locality: e.target.value })}
                placeholder="e.g. Ambad"
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Phone">
                <Input
                  value={form.phone}
                  onChange={(e) => onChange({ ...form, phone: e.target.value })}
                  inputMode="tel"
                />
              </Field>
              <Field label="Experience (yrs)">
                <Input
                  type="number"
                  min={1}
                  value={form.experienceYears}
                  onChange={(e) => onChange({ ...form, experienceYears: e.target.value })}
                />
              </Field>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-brand-900/8 bg-white p-6 shadow-soft">
        <h3 className="text-sm font-extrabold text-brand-950">Weekly availability</h3>
        <p className="mt-1 text-xs text-slate-500">
          Days you're free to take jobs. Booking auto-match prefers pros available on the slot date.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {WEEKDAYS.map((d) => {
            const on = form.availability.includes(d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => onToggleDay(d)}
                className={`rounded-xl border-2 px-4 py-2 text-sm font-bold transition-all ${
                  on
                    ? "border-brand-600 bg-brand-50 text-brand-900"
                    : "border-brand-900/10 bg-white text-slate-400 hover:border-brand-400"
                }`}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-brand-900/8 bg-white p-6 shadow-soft">
        <h3 className="text-sm font-extrabold text-brand-950">Private notes</h3>
        <p className="mt-1 text-xs text-slate-500">Only visible to you — parking spots, building access codes, tool reminders.</p>
        <Textarea
          className="mt-3"
          value={form.proNotes}
          onChange={(e) => onChange({ ...form, proNotes: e.target.value })}
          placeholder="e.g. Gate pass needed at Sai Residency — ask for Ramesh at security…"
        />
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" loading={saving}>
          Save changes
        </Button>
        {saved ? (
          <span className="inline-flex items-center gap-1 text-sm font-bold text-emerald-600">
            <CheckCircle2 className="h-4 w-4" /> Saved
          </span>
        ) : null}
      </div>
    </form>
  );
}
