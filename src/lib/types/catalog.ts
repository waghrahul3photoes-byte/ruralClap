/* Catalog & public-marketplace types: categories, services, providers as they
 * appear on cards/listings, plus promo-code shapes. */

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

/** A professional as listed on service detail / booking (no contact details). */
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

export type ServiceDetail = {
  service: Service;
  providers: Provider[];
};

/** Slot availability response for a professional + date. */
export type Availability = {
  date: string;
  providerId: number | null;
  booked: string[];
  locality: string | null;
  /** true = covered, false = outside the pro's drawn areas, null = can't determine */
  coversLocality: boolean | null;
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
