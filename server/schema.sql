-- ruralClap — Nashik home services marketplace
-- Idempotent schema: safe to run on every boot.
-- Note: CREATE TABLE statements come first, then ALTERs/INDEXes — the ALTERs
-- migrated older dev databases, but on a fresh database the tables must exist
-- before any ALTER TABLE / CREATE INDEX can reference them.

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT UNIQUE NOT NULL,
  phone         TEXT,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'customer', -- customer | professional | admin
  city          TEXT DEFAULT 'Nashik',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id           SERIAL PRIMARY KEY,
  slug         TEXT UNIQUE NOT NULL,
  name         TEXT NOT NULL,
  name_marathi TEXT,
  tagline      TEXT,
  icon         TEXT,
  color        TEXT,
  keywords     TEXT NOT NULL DEFAULT '',
  sort_order   INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS services (
  id              SERIAL PRIMARY KEY,
  category_id     INT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  slug            TEXT UNIQUE NOT NULL,
  name            TEXT NOT NULL,
  name_marathi    TEXT,
  description     TEXT,
  price           INT NOT NULL, -- starting price in INR
  unit            TEXT NOT NULL DEFAULT 'per visit',
  duration_minutes INT NOT NULL DEFAULT 60,
  popular         BOOLEAN NOT NULL DEFAULT false,
  keywords        TEXT NOT NULL DEFAULT '',
  sort_order      INT NOT NULL DEFAULT 0
);

-- Service areas (localities) the platform covers. Admin-managed; the public
-- /localities & /meta endpoints, the booking dropdown and the footer render
-- only active rows.
CREATE TABLE IF NOT EXISTS localities (
  id          SERIAL PRIMARY KEY,
  name        TEXT UNIQUE NOT NULL,
  pincode     TEXT,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- keep existing dev databases in sync with the keywords columns
ALTER TABLE categories ADD COLUMN IF NOT EXISTS keywords TEXT NOT NULL DEFAULT '';
ALTER TABLE services ADD COLUMN IF NOT EXISTS keywords TEXT NOT NULL DEFAULT '';

-- Platform commission model: each service carries a commission %; the fee is
-- frozen on the booking at creation time so admin earnings stay historically accurate.
ALTER TABLE services ADD COLUMN IF NOT EXISTS commission_percent NUMERIC(4,1) NOT NULL DEFAULT 15;

-- Soft deactivation: admins can take a service off the catalog without breaking
-- existing bookings (they snapshot price/name/fee at booking time).
ALTER TABLE services ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

-- Soft deactivation for master services (categories): a deactivated master is
-- hidden from the public catalog, and deactivating one also takes its active
-- services off the catalog (existing bookings keep their snapshots).
ALTER TABLE categories ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS providers (
  id              SERIAL PRIMARY KEY,
  name            TEXT NOT NULL,
  phone           TEXT,
  email           TEXT,
  bio             TEXT,
  experience_years INT NOT NULL DEFAULT 1,
  rating          NUMERIC(2,1) NOT NULL DEFAULT 4.5,
  reviews_count   INT NOT NULL DEFAULT 0,
  verified        BOOLEAN NOT NULL DEFAULT true,
  locality        TEXT,
  service_ids     INT[] NOT NULL DEFAULT '{}',
  jobs_done       INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pro work gallery — before/after photos of jobs done, shown on the pro's
-- public profile and provider cards. Uploads are pre-optimized client-side
-- (≤1600px JPEG, ~200-400KB) so rows stay small; stored as bytea in Postgres
-- with no external storage dependency.
CREATE TABLE IF NOT EXISTS provider_photos (
  id          SERIAL PRIMARY KEY,
  provider_id INT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL DEFAULT 'after' CHECK (kind IN ('before', 'after')),
  mime        TEXT NOT NULL DEFAULT 'image/jpeg',
  width       INT NOT NULL DEFAULT 0,
  height      INT NOT NULL DEFAULT 0,
  bytes       BYTEA NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS provider_photos_provider_idx ON provider_photos(provider_id);

CREATE TABLE IF NOT EXISTS bookings (
  id           SERIAL PRIMARY KEY,
  booking_code TEXT UNIQUE NOT NULL,
  user_id      INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  service_id   INT NOT NULL REFERENCES services(id),
  provider_id  INT REFERENCES providers(id),
  slot_date    DATE NOT NULL,
  slot_time    TEXT NOT NULL,
  locality     TEXT,
  address      TEXT NOT NULL,
  landmark     TEXT,
  notes        TEXT,
  status       TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | in_progress | completed | cancelled
  total_price  INT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Promo codes: admin-created discounts applied at checkout. Codes are stored
-- uppercase; a booking snapshots the code + discount so history never changes.
-- (Defined after bookings — promo_usages references it.)
CREATE TABLE IF NOT EXISTS promo_codes (
  id                SERIAL PRIMARY KEY,
  code              TEXT UNIQUE NOT NULL,
  kind              TEXT NOT NULL DEFAULT 'percent' CHECK (kind IN ('percent', 'flat')),
  value             NUMERIC(8,2) NOT NULL CHECK (value > 0),
  min_booking_value NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (min_booking_value >= 0),
  max_discount      NUMERIC(10,2) CHECK (max_discount IS NULL OR max_discount > 0),
  valid_from        DATE,
  valid_until       DATE,
  usage_limit       INT CHECK (usage_limit IS NULL OR usage_limit > 0),
  per_user_limit    INT NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  used_count        INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per redemption; the per-user limit counts these.
CREATE TABLE IF NOT EXISTS promo_usages (
  id              SERIAL PRIMARY KEY,
  promo_id        INT NOT NULL REFERENCES promo_codes(id) ON DELETE CASCADE,
  booking_id      INT REFERENCES bookings(id) ON DELETE CASCADE,
  user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  discount_amount NUMERIC(10,2) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_promo_usages_promo ON promo_usages(promo_id);
CREATE INDEX IF NOT EXISTS idx_promo_usages_user ON promo_usages(user_id);

-- Booking lifecycle notification audit: every SMS/WhatsApp/email attempt is
-- recorded (Knock), so admin can see what was sent even before API keys are
-- configured (status 'skipped'). status: queued | sent | skipped | failed
CREATE TABLE IF NOT EXISTS notifications (
  id          SERIAL PRIMARY KEY,
  booking_id  INT REFERENCES bookings(id) ON DELETE CASCADE,
  user_id     INT REFERENCES users(id) ON DELETE CASCADE,
  provider_id INT REFERENCES providers(id) ON DELETE CASCADE,
  event       TEXT NOT NULL,
  channel     TEXT NOT NULL DEFAULT 'sms,whatsapp,email',
  recipient   TEXT,
  status      TEXT NOT NULL DEFAULT 'queued',
  error       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_booking ON notifications(booking_id);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

-- In-app notification centre: the audit rows double as the feed, carrying a
-- human-readable title/body, a deep link and read state.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS body TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read BOOLEAN NOT NULL DEFAULT FALSE;

-- Pro dashboard alert read-state: which derived-feed items (keys like 'new-12',
-- 'done-12', 'update-12') a pro has already seen. Survives page refresh.
CREATE TABLE IF NOT EXISTS provider_notification_reads (
  id          SERIAL PRIMARY KEY,
  provider_id INT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  notif_key   TEXT NOT NULL,
  read_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider_id, notif_key)
);
CREATE INDEX IF NOT EXISTS idx_provider_notif_reads_provider ON provider_notification_reads(provider_id);

CREATE TABLE IF NOT EXISTS reviews (
  id          SERIAL PRIMARY KEY,
  booking_id  INT REFERENCES bookings(id) ON DELETE SET NULL,
  provider_id INT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating      INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- provider <-> user account link (for the pro dashboard)
ALTER TABLE providers ADD COLUMN IF NOT EXISTS user_id INT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_providers_user ON providers(user_id);

-- payment tracking (pay-after-service MVP; Razorpay/UPI gateway ready)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending'; -- pending | paid | failed | refunded
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'cod';     -- cod | upi | card

-- Razorpay online payment audit trail (order created at checkout, payment id on success)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT;

-- Razorpay refund audit trail (admin-initiated gateway refunds)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_id TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;

-- frozen platform fee per booking (set at creation time)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS platform_fee INT;

-- pro panel extras: personal notes (profile tab) + weekly availability (Mon..Sun)
ALTER TABLE providers ADD COLUMN IF NOT EXISTS pro_notes TEXT;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS availability TEXT[] NOT NULL DEFAULT '{Mon,Tue,Wed,Thu,Fri,Sat,Sun}';

-- Provider lifecycle: "hold" — suspended pros are excluded from the marketplace
-- (no new job assignments, no job/payout actions) until the admin releases them.
ALTER TABLE providers ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'; -- active | suspended
-- Per-pro commission override: NULL = inherit the service default at booking time.
ALTER TABLE providers ADD COLUMN IF NOT EXISTS commission_percent NUMERIC(3,1);

-- Professional coverage areas: drawn on a map and stored as GeoJSON polygons
-- ([lng, lat] order, matching MapLibre GL / Google Maps). service_areas is the
-- derived list of locality names whose centres fall inside the polygons.
-- Empty coverage = the pro serves anywhere (legacy behaviour).
ALTER TABLE providers ADD COLUMN IF NOT EXISTS coverage_geo JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS service_areas TEXT[] NOT NULL DEFAULT '{}';

-- Centre points for localities: used to resolve a booking's locality to a map
-- point so the server can hard-block bookings outside a pro's coverage.
ALTER TABLE localities ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE localities ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;

-- The resolved booking point (audit + future routing). Null when the locality
-- has no coordinates — the coverage check is then skipped (can't verify).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;

-- Promo snapshot on the booking: total_price holds the discounted total the
-- customer actually pays (payments, pro earnings and refunds all read it), so
-- original_price remembers the pre-discount amount for display, and the code +
-- discount are kept for history.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promo_id INT REFERENCES promo_codes(id) ON DELETE SET NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promo_code TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS original_price NUMERIC(10,2);

-- Payout requests: pros withdraw from their earnings; admin approves / rejects.
CREATE TABLE IF NOT EXISTS payouts (
  id           SERIAL PRIMARY KEY,
  provider_id  INT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  amount       INT NOT NULL CHECK (amount > 0),
  status       TEXT NOT NULL DEFAULT 'requested', -- requested | approved | paid | rejected
  admin_note   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payouts_provider ON payouts(provider_id);
CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts(status);

CREATE INDEX IF NOT EXISTS idx_services_category ON services(category_id);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_providers_service ON providers USING GIN (service_ids);
CREATE UNIQUE INDEX IF NOT EXISTS idx_providers_phone ON providers(phone);

-- Slot integrity is enforced atomically: a professional can hold at most one
-- live job per time slot. The app checks and returns a friendly 409; this
-- partial unique index is the race-proof backstop (create route uses
-- ON CONFLICT DO NOTHING, so two simultaneous bookings can never both win).
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_slot_live
  ON bookings(provider_id, slot_date, slot_time)
  WHERE status IN ('confirmed', 'in_progress');

-- Customer-saved addresses: one-tap autofill presets in the booking wizard.
-- Presets are an input convenience only — bookings snapshot their own
-- locality/address/pin, so this table never changes booking semantics.
CREATE TABLE IF NOT EXISTS saved_addresses (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label       TEXT NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
  locality    TEXT,
  address     TEXT NOT NULL,
  landmark    TEXT,
  lat         DOUBLE PRECISION,
  lng         DOUBLE PRECISION,
  is_default  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_saved_addresses_user ON saved_addresses(user_id);

-- Arrival-verification OTPs: issued when the pro starts a visit, confirmed by
-- the customer on their phone (trust + safety). Only the bcrypt hash is stored
-- (never the plaintext); codes are single-use with a short TTL. Attempts and
-- resends are persisted so the anti-brute-force budget survives restarts.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS arrival_otp_hash TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS arrival_otp_expires_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS arrival_otp_attempts INT NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS arrival_otp_resends INT NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS arrival_verified_at TIMESTAMPTZ;

-- Slot-reminder dedupe: which reminder offsets (e.g. '24h') were already sent
-- for a confirmed booking. Appended atomically by the reminder sweep, so a
-- racing sweep can never double-send.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminders_sent TEXT[] NOT NULL DEFAULT '{}';
-- The recurring reminder sweep scans on status first.
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
