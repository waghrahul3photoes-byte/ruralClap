import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ImagePlus, Images, Trash2, UserRound } from "lucide-react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { Button, ConfirmDialog, EmptyState, Field, Input, Textarea } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { api } from "../../lib/api";
import type { ProviderPhoto } from "../../lib/types";
import { PHOTO_KINDS, photoUrl, readFileAsDataUrl, uploadPhoto } from "../../lib/photos";
import type { PhotoKind } from "../../lib/photos";
import ImageCropper from "../../components/ImageCropper";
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
  return (
    <div className="space-y-6">
      {form ? (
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
            <p className="mt-1 text-xs text-slate-500">
              Only visible to you — parking spots, building access codes, tool reminders.
            </p>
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
      ) : (
        <EmptyState
          icon={<UserRound className="h-10 w-10" />}
          title="Manage your profile"
          desc="Update your bio, working hours and contact details — they're shown to customers."
        >
          <Button size="sm" onClick={openForm} className="mt-2">
            <UserRound className="h-4 w-4" /> Edit profile
          </Button>
        </EmptyState>
      )}

      <WorkGallery />
    </div>
  );
}

/* ---------- before/after work gallery ---------- */

const KIND_LABELS: Record<PhotoKind, string> = {
  before: "Before",
  after: "After",
};

function WorkGallery() {
  const { notify } = useToast();
  const [photos, setPhotos] = useState<ProviderPhoto[] | null>(null);
  const [pickerKind, setPickerKind] = useState<PhotoKind | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    api<ProviderPhoto[]>("/providers/me/photos")
      .then(setPhotos)
      .catch((e) => {
        console.error("work gallery:", e);
        setPhotos([]);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pickPhoto = async (kind: PhotoKind) => {
    if (!fileRef.current) return;
    setPickerKind(kind);
    fileRef.current.value = "";
    fileRef.current.click();
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify("Please choose an image file (JPEG, PNG or WebP).");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      notify("That photo is over 8MB — choose a smaller one.");
      return;
    }
    try {
      setCropSrc(await readFileAsDataUrl(file));
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const onCropDone = async (blob: Blob) => {
    if (!pickerKind) return;
    setUploading(true);
    try {
      await uploadPhoto(blob, pickerKind);
      setCropSrc(null);
      setPickerKind(null);
      load();
      notify(`${KIND_LABELS[pickerKind]} photo added — customers can see your work.`, "success");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const deletePhoto = async () => {
    if (!confirmId) return;
    setDeletingId(confirmId);
    try {
      await api(`/providers/me/photos/${confirmId}`, { method: "DELETE" });
      setConfirmId(null);
      load();
      notify("Photo removed.", "success");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const byKind = (kind: PhotoKind) => (photos ?? []).filter((p) => p.kind === kind);

  return (
    <div className="rounded-2xl border border-brand-900/8 bg-white p-6 shadow-soft">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
        <Images className="h-5 w-5 text-brand-700" /> Work gallery
      </h3>
      <p className="mt-1 text-xs text-slate-500">
        Show customers your craft — add “before” and “after” shots of real jobs. Photos are auto-cropped and optimized,
        so uploads are quick even on mobile data.
      </p>

      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFile} />

      {photos === null ? (
        <p className="mt-4 text-sm text-slate-400">Loading your photos…</p>
      ) : (
        <div className="mt-5 grid gap-6 sm:grid-cols-2">
          {PHOTO_KINDS.map((kind) => {
            const items = byKind(kind);
            return (
              <div key={kind}>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-500">
                    {KIND_LABELS[kind]}
                    <span className="rounded-full bg-brand-900/5 px-2 py-0.5 text-[11px] font-bold text-brand-800">
                      {items.length}/12
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={items.length >= 12 || uploading}
                    onClick={() => pickPhoto(kind)}
                  >
                    <ImagePlus className="h-4 w-4" /> Add
                  </Button>
                </div>

                {items.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => pickPhoto(kind)}
                    className="mt-3 flex h-28 w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brand-900/10 text-slate-400 transition-colors hover:border-brand-500 hover:text-brand-700"
                  >
                    <ImagePlus className="h-6 w-6" />
                    <span className="text-xs font-bold">Add a {kind === "before" ? "before" : "after"} photo</span>
                  </button>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {items.map((p) => (
                      <div key={p.id} className="group relative overflow-hidden rounded-xl">
                        <img
                          src={photoUrl(p.provider_id, p.id)}
                          alt={`${KIND_LABELS[kind]} work photo`}
                          loading="lazy"
                          className="h-24 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <button
                          type="button"
                          onClick={() => setConfirmId(p.id)}
                          className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-brand-950/60 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-rose-600 group-hover:opacity-100"
                          aria-label={`Delete ${KIND_LABELS[kind]} photo`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        {p.width > 0 ? (
                          <span className="absolute bottom-1 left-1.5 rounded bg-brand-950/60 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                            {p.width}×{p.height}
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ImageCropper open={cropSrc !== null} src={cropSrc} onCancel={() => setCropSrc(null)} onDone={onCropDone} />

      <ConfirmDialog
        open={confirmId !== null}
        title="Delete this photo?"
        message="This removes the photo from your public gallery. Customers will no longer see it on your profile card."
        confirmLabel="Delete photo"
        loading={deletingId !== null}
        onConfirm={deletePhoto}
        onCancel={() => setConfirmId(null)}
      />
    </div>
  );
}
