/* Booking types — a customer booking as returned by /bookings and the
 * admin/pro views of it (see admin.ts and pro.ts for those extensions). */

export type Booking = {
  id: number;
  booking_code: string;
  service_id: number;
  provider_id: number | null;
  slot_date: string;
  slot_time: string;
  locality: string | null;
  address: string;
  landmark: string | null;
  notes: string | null;
  status: string;
  total_price: number;
  created_at: string;
  service_name: string;
  service_slug: string;
  service_price: number;
  category_name: string;
  category_icon: string;
  provider_name: string | null;
  provider_rating: number | null;
  provider_locality: string | null;
  reviewed: boolean;
  payment_status?: string;
  payment_method?: string;
  lat?: number | null;
  lng?: number | null;
  promo_id?: number | null;
  promo_code?: string | null;
  discount_amount?: number;
  original_price?: number | null;
  // Set when the customer verified the pro's arrival with the SMS code.
  arrival_verified_at?: string | null;
};
