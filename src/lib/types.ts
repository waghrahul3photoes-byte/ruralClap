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
  /** Latest work-photo refs of the top verified pros offering this service. */
  top_provider_photos?: { provider_id: number; photo_id: number }[];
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

/** A geographic point as produced by the PinMap (and consumed by coverage checks). */
export type LatLng = { lat: number; lng: number };

export type CoverageLocality = {
  name: string;
  lat: number;
  lng: number;
};

/** A before/after work photo stored server-side (bytes live in Postgres bytea). */
export type ProviderPhoto = {
  id: number;
  provider_id: number;
  kind: "before" | "after";
  mime: string;
  width: number;
  height: number;
  created_at: string;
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
  promo_id?: number | null;
  promo_code?: string | null;
  discount_amount?: number;
  original_price?: number | null;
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
  /** Per-pro commission override; null = inherits the per-service default. */
  commission_percent?: number | null;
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

export type ServiceDetail = {
  service: Service;
  providers: Provider[];
};

/** A service a professional offers, as shown on the public pro profile. */
export type ProviderService = {
  id: number;
  slug: string;
  name: string;
  name_marathi: string | null;
  price: number;
  unit: string;
  duration_minutes: number;
  category_name: string;
  category_slug: string;
  category_icon: string;
  category_color: string | null;
};

/** Public professional profile — contact details and raw polygons are never shipped. */
export type PublicProviderProfile = Omit<Provider, "phone" | "email"> & {
  has_coverage?: boolean;
  /** Drawn service-area polygons ([lng, lat] rings) — absent/empty = serves anywhere. */
  coverage?: GeoPolygon[];
  services: ProviderService[];
};

/** Per-professional coverage verdicts from GET /coverage/check. */
export type CoverageCheck = {
  results: Record<string, boolean>;
};

/** Admin promo-code row (from GET /admin/promos). */
export type PromoCode = {
  id: number;
  code: string;
  kind: "percent" | "flat";
  value: number;
  min_booking_value: number;
  max_discount: number | null;
  valid_from: string | null;
  valid_until: string | null;
  usage_limit: number | null;
  per_user_limit: number;
  used_count: number;
  active: boolean;
  created_at: string;
};

/** Response from POST /promos/validate when the code applies. */
export type PromoValidate = {
  valid: true;
  code: string;
  kind: "percent" | "flat";
  value: number;
  discount: number;
};

/** In-app notification centre feed item (GET /notifications). */
export type AppNotification = {
  id: number;
  booking_id: number | null;
  event: string;
  channel: string;
  status: string;
  recipient: string | null;
  title: string | null;
  body: string | null;
  link: string | null;
  read: boolean;
  created_at: string;
};

export type Availability = {
  date: string;
  providerId: number | null;
  booked: string[];
  locality: string | null;
  /** true = covered, false = outside the pro's drawn areas, null = can't determine */
  coversLocality: boolean | null;
};
