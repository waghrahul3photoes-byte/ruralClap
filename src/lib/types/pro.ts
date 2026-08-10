/* Professional-panel types: stats, the job queue, earnings history, reviews,
 * in-app alerts and payout requests. */
import type { Booking } from "./booking";
import type { ProviderProfile } from "./providers";

/** A job in the pro's queue — a booking enriched with customer contact. */
export type ProJob = Booking & {
  customer_name: string;
  customer_phone: string | null;
  duration_minutes?: number;
};

export type ProMonth = {
  month: string; // YYYY-MM
  jobs: number;
  earnings: number;
};

/** One completed job in the pro's earnings history, with the fee frozen at booking time. */
export type ProEarningRow = {
  id: number;
  booking_code: string;
  service_name: string;
  slot_date: string;
  slot_time: string;
  total_price: number;
  platform_fee: number;
  created_at: string;
  customer_name: string | null;
  customer_phone: string | null;
  address: string;
  locality: string | null;
  notes: string | null;
  payment_method: string | null;
  payment_status: string | null;
  promo_code: string | null;
  discount_amount: number | null;
};

export type ProStats = {
  profile: ProviderProfile;
  completed: number;
  in_progress: number;
  upcoming: number;
  cancelled: number;
  earnings: number; // lifetime after platform commission
  this_month: number;
  platform_fees: number;
  withdrawn: number;
  pending_withdrawals: number;
  available_balance: number;
  byMonth: ProMonth[];
  job_history: ProEarningRow[];
};

export type ProReview = {
  id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  customer_name: string;
};

export type ProNotification = {
  id: string;
  /** The booking this alert refers to — tap-through jumps to its job card. */
  booking_id: number;
  type: "job" | "earnings" | "info";
  title: string;
  body: string;
  time: string;
  read: boolean;
};

export type ProPayout = {
  id: number;
  provider_id: number;
  amount: number;
  status: "requested" | "approved" | "paid" | "rejected";
  admin_note: string | null;
  created_at: string;
  processed_at: string | null;
};

export type ProPayouts = {
  payouts: ProPayout[];
  pendingAmount: number;
};
