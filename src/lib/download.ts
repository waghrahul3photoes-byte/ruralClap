import { getToken } from "./api";

/**
 * Fetches an authenticated CSV endpoint and triggers a browser download.
 * Shared by the pro and admin earnings exports so both flows keep the same
 * token wiring, error handling and blob-URL cleanup.
 */
export async function downloadCsv(path: string, filename: string): Promise<void> {
  const res = await fetch(`/api${path}`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) throw new Error("Couldn't export earnings — try again.");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
