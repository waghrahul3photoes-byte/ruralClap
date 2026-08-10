import { useEffect, useState } from "react";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";
import { Crop, X } from "lucide-react";
import { Button } from "./ui";
import { PHOTO_ASPECT, cropAndOptimize } from "../lib/photos";
import "react-easy-crop/react-easy-crop.css";

/* ---------- modal crop + optimize for before/after work photos ---------- */

export default function ImageCropper({
  open,
  src,
  onCancel,
  onDone,
}: {
  open: boolean;
  src: string | null;
  onCancel: () => void;
  onDone: (blob: Blob) => void;
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [pixels, setPixels] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      setPixels(null);
    }
  }, [open]);

  if (!open || !src) return null;

  const apply = async () => {
    if (!pixels) return;
    setBusy(true);
    try {
      const blob = await cropAndOptimize(src, pixels);
      onDone(blob);
    } catch (e) {
      // surface through the caller's toast path
      onCancel();
      window.setTimeout(() => {
        throw e;
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-brand-950/70 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-brand-900/8 px-5 py-3.5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-950">
            <Crop className="h-4 w-4 text-brand-700" /> Crop your photo
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-brand-900/5 hover:text-brand-950"
            aria-label="Close cropper"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative h-72 bg-brand-950 sm:h-96">
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            aspect={PHOTO_ASPECT}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_area, areaPixels) => setPixels(areaPixels)}
          />
        </div>

        <div className="space-y-4 px-5 py-4">
          <label className="block text-xs font-bold text-slate-500">
            Zoom
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="mt-2 w-full accent-brand-700"
            />
          </label>
          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button size="sm" loading={busy} onClick={apply}>
              <Crop className="h-4 w-4" /> Apply &amp; upload
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
