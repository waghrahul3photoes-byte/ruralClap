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
