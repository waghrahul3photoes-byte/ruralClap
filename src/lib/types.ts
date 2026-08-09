export type Category = {
  id: number;
  slug: string;
  name: string;
  name_marathi: string | null;
  tagline: string | null;
  icon: string;
  color: string;
  sort_order: number;
  service_count: number;
  starting_price: number | null;
};

export type Service = {
  id: number;
  category_id: number;
  slug: string;
  name: string;
  name_marathi: string | null;
  description: string | null;
  price: number;
  unit: string;
  duration_minutes: number;
  popular: boolean;
  sort_order: number;
  category_name: string;
  category_slug: string;
  category_icon: string;
  category_color?: string | null;
  provider_count: number;
};

export type Provider = {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  bio: string | null;
  experience_years: number;
  rating: number;
  reviews_count: number;
  verified: boolean;
  locality: string | null;
  service_ids: number[];
  jobs_done: number;
  service_areas?: string[];
  has_coverage?: boolean;
};

/** A GeoJSON Polygon with [lng, lat] coordinates (MapLibre / Google Maps order). */
export type GeoPolygon = {
  type: "Polygon";
  coordinates: number[][][];
};

export type CoverageLocality = {
  name: string;
  lat: number;
  lng: number;
};

export type ProviderCoverage = {
  coverage: GeoPolygon[];
  service_areas: string[];
  has_coverage: boolean;
  localities?: CoverageLocality[];
};

export type User = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  city: string | null;
  created_at: string;
};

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
};

export type ProviderProfile = {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  bio: string | null;
  experience_years: number;
  rating: number;
  reviews_count: number;
  verified: boolean;
  locality: string | null;
  service_ids: number[];
  jobs_done: number;
  user_id: number | null;
  created_at?: string;
  pro_notes?: string | null;
  availability?: string[];
  status?: string; // active | suspended
};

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

export type AdminBooking = Booking & {
  customer_name: string;
  customer_phone: string | null;
};

export type ServiceDetail = {
  service: Service;
  providers: Provider[];
};

export type Availability = {
  date: string;
  providerId: number | null;
  booked: string[];
  locality: string | null;
  /** true = covered, false = outside the pro's drawn areas, null = can't determine */
  coversLocality: boolean | null;
};
