/* Customer-saved address — one-tap autofill presets in the booking wizard.
 * Presets are an input convenience only; a booking snapshots its own
 * locality/address/pin at creation time. */

export type SavedAddress = {
  id: number;
  label: string;
  locality: string | null;
  address: string;
  landmark: string | null;
  lat: number | null;
  lng: number | null;
  is_default: boolean;
  created_at: string;
};
