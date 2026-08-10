import type { ProviderPhoto } from "./types";
import { getToken } from "./api";

export const PHOTO_KINDS = ["before", "after"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export const PHOTO_ASPECT = 4 / 3; // consistent before/after framing
export const PHOTO_MAX_EDGE = 1600; // px — plenty for mobile cards, tiny for bytea
export const PHOTO_QUALITY = 0.78; // JPEG — 200-400KB per photo, phone-camera originals stay 4-5MB

export function photoUrl(providerId: number, photoId: number): string {
  return `/api/providers/${providerId}/photos/${photoId}`;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the image file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode the image."));
    img.src = src;
  });
}

/**
 * One canvas pass: crop to the selected area, flatten to white (PNG
 * transparency), downscale to ≤ PHOTO_MAX_EDGE on the longest edge and encode
 * as JPEG at PHOTO_QUALITY. Modern browsers honour EXIF orientation when
 * drawing <img> to canvas, so phone shots stay upright.
 */
export async function cropAndOptimize(
  src: string,
  crop: { x: number; y: number; width: number; height: number },
  opts: { maxEdge?: number; quality?: number } = {}
): Promise<Blob> {
  const maxEdge = opts.maxEdge ?? PHOTO_MAX_EDGE;
  const quality = opts.quality ?? PHOTO_QUALITY;
  const img = await loadImage(src);

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(crop.width));
  canvas.height = Math.max(1, Math.round(crop.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported in this browser.");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);

  // Downscale when the crop still exceeds the target edge.
  const scale = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
  let out = canvas;
  if (scale < 1) {
    const small = document.createElement("canvas");
    small.width = Math.max(1, Math.round(canvas.width * scale));
    small.height = Math.max(1, Math.round(canvas.height * scale));
    const sctx = small.getContext("2d");
    if (!sctx) throw new Error("Canvas is not supported in this browser.");
    sctx.fillStyle = "#ffffff";
    sctx.fillRect(0, 0, small.width, small.height);
    sctx.drawImage(canvas, 0, 0, small.width, small.height);
    out = small;
  }

  return new Promise<Blob>((resolve, reject) => {
    out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Image encoding failed."))), "image/jpeg", quality);
  });
}

/** Upload an already-optimized photo body as raw image/* (bypasses JSON parser). */
export async function uploadPhoto(blob: Blob, kind: PhotoKind): Promise<{ photo: ProviderPhoto }> {
  const res = await fetch("/api/providers/me/photos", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getToken() ?? ""}`,
      "Content-Type": blob.type || "image/jpeg",
      "X-Photo-Kind": kind,
    },
    body: blob,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Upload failed (${res.status})`);
  }
  return res.json();
}
