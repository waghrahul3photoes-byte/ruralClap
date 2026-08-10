/* Admin-console types: stats, earnings, CRUD rows and the payout/commission
 * tables. AdminBooking/AdminProvider extend their public counterparts. */
import type { Booking } from "./booking";
import type { Provider } from "./catalog";
import type { ProPayout } from "./pro";

export type AdminPayout = ProPayout & {
  provider_name: string;
  provider_locality: string | null;
  provider_phone: string | null;
  provider_user_id: number | null;
};

export type AdminStats = {
  users: number;
  providers: number;
  pending_providers: number;
  suspended_providers: number;
  bookings: number;
  confirmed: number;
  in_progress: number;
  completed: number;
  cancelled: number;
  revenue: number;
  avg_rating: number;
};

export type AdminProvider = Provider & {
  user_name: string | null;
  user_email: string | null;
  created_at?: string;
  total_jobs?: number;
  earned?: number;
  status?: string; // active | suspended
  category_names?: string[];
  availability?: string[];
  pro_notes?: string | null;
  photo_count?: number;
  latest_photo_id?: number | null;
  /** Per-pro commission override; null = inherit the service default at booking time. */
  commission_percent?: number | null;
};

export type AdminService = {
  id: number;
  slug: string;
  name: string;
  name_marathi: string | null;
  description: string | null;
  price: number;
  unit: string;
  duration_minutes: number;
  popular: boolean;
  active: boolean;
  commission_percent: number;
  category_id: number;
  category_name: string;
  category_slug: string;
};

export type AdminCategory = {
  id: number;
  name: string;
  slug: string;
  name_marathi: string | null;
  tagline: string | null;
  icon: string | null;
  color: string | null;
  keywords: string;
  sort_order: number;
  active: boolean;
  service_count: number;
  starting_price: number | null;
};

export type AdminLocality = {
  id: number;
  name: string;
  pincode: string | null;
  active: boolean;
  sort_order: number;
  lat?: number | null;
  lng?: number | null;
};

export type AdminCategoryEarnings = {
  category: string;
  bookings: number;
  gross: number;
  fees: number;
  payout: number;
};

export type AdminMonthEarnings = {
  month: string; // YYYY-MM
  bookings: number;
  gross: number;
  fees: number;
};

export type AdminTopPro = {
  name: string;
  verified: boolean;
  locality: string | null;
  jobs: number;
  gross: number;
  fees: number;
};

export type AdminEarnings = {
  overview: {
    gross_revenue: number;
    platform_earnings: number;
    pro_payouts: number;
    online_collected: number;
    refunded_amount: number;
    pending_amount: number;
    paid_bookings: number;
    refunded_bookings: number;
    pending_payments: number;
  };
  byCategory: AdminCategoryEarnings[];
  byMonth: AdminMonthEarnings[];
  topPros: AdminTopPro[];
};

/** Filtered totals for the admin earnings export (gross, fees, pro payouts). */
export type AdminEarningsTotals = {
  gross: number;
  fees: number;
  payouts: number;
  count: number;
};

export type AdminBooking = Booking & {
  customer_name: string;
  customer_phone: string | null;
};
