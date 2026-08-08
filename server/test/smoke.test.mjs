// ruralClap — API smoke tests (node:test).
//
// Self-contained: creates a throwaway Postgres database, applies the schema +
// seed, boots the Express API in-process (no Vite, no listening port in the
// sandbox), runs the assertions, then drops the database. The dev database is
// never touched.
//
// Run with: npm test   (node --test server/test/)

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const PG = { host: "localhost", user: "postgres", password: "postgres" };
const DB_NAME = `ruralclap_test_${process.pid}_${Date.now().toString(36)}`;
const PG_ENV = { ...process.env, PGPASSWORD: PG.password };

let server;
let base = "";
let adminToken = "";
let customerToken = "";
let proToken = "";
let customerId = 0;
let svcId = 0;
let proId = 0;
let catId = 0;
let queryFn;

const pad = (n) => String(n).padStart(2, "0");
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const tomorrow = localDate(new Date(Date.now() + 24 * 60 * 60 * 1000));

async function req(path, { method = "GET", body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body */
  }
  return { status: res.status, data };
}

before(async () => {
  // Best-effort: the sandbox Postgres can be stopped between sessions.
  try {
    execSync("service postgresql start", { stdio: "ignore", timeout: 20000 });
  } catch {
    /* already running or no service wrapper */
  }
  // Wait for the server to accept connections before creating the test DB.
  for (let i = 0; i < 20; i++) {
    try {
      execSync(`pg_isready -h ${PG.host} -p 5432 -U ${PG.user}`, { env: PG_ENV, stdio: "ignore" });
      break;
    } catch {
      if (i === 19) throw new Error("PostgreSQL did not become ready — start it before running the tests.");
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  try {
    execSync(`createdb -h ${PG.host} -U ${PG.user} ${DB_NAME}`, { env: PG_ENV, stdio: "pipe" });
  } catch (e) {
    throw new Error(`createdb failed: ${e.stderr?.toString().trim() || e.message}`);
  }
  process.env.DATABASE_URL = `postgres://${PG.user}:${PG.password}@${PG.host}:5432/${DB_NAME}`;
  process.env.NODE_ENV = "development";

  const { ensureDb, query } = await import("../db.mjs");
  queryFn = query;
  await ensureDb(); // schema + seed (+ demo accounts)

  const { createApp } = await import("../index.mjs");
  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;

  // Demo accounts share password "password123" (see seed.mjs seedDemo()).
  const admin = await req("/auth/login", { method: "POST", body: { email: "admin@ruralclap.in", password: "password123" } });
  const customer = await req("/auth/login", { method: "POST", body: { email: "customer@ruralclap.in", password: "password123" } });
  const pro = await req("/auth/login", { method: "POST", body: { email: "pro@ruralclap.in", password: "password123" } });
  assert.equal(admin.status, 200, "admin demo login");
  assert.equal(customer.status, 200, "customer demo login");
  assert.equal(pro.status, 200, "pro demo login");
  adminToken = admin.data.token;
  customerToken = customer.data.token;
  proToken = pro.data.token;
  customerId = customer.data.user.id;

  const svc = await queryFn(`SELECT id FROM services WHERE slug = 'ac-service'`);
  const amit = await queryFn(`SELECT id FROM providers WHERE name = 'Amit Deshmukh'`);
  const cat = await queryFn(`SELECT id FROM categories ORDER BY sort_order, id LIMIT 1`);
  assert.ok(svc.rowCount > 0 && amit.rowCount > 0 && cat.rowCount > 0, "seed catalog present");
  svcId = svc.rows[0].id;
  proId = amit.rows[0].id;
  catId = cat.rows[0].id;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  const { pool } = await import("../db.mjs");
  await pool.end();
  try {
    execSync(`dropdb -h ${PG.host} -U ${PG.user} --if-exists ${DB_NAME}`, { env: PG_ENV, stdio: "ignore" });
  } catch {
    /* cleanup is best-effort; a leftover temp DB is harmless */
  }
});

/* ---------- public catalog ---------- */

test("public catalog is served", async () => {
  const cats = await req("/categories");
  const svcs = await req("/services");
  assert.equal(cats.status, 200);
  assert.equal(svcs.status, 200);
  assert.ok(Array.isArray(cats.data) && cats.data.length > 0, "categories non-empty");
  assert.ok(Array.isArray(svcs.data) && svcs.data.length > 0, "services non-empty");
});

/* ---------- auth ---------- */

test("register, login and wrong-password are handled", async () => {
  const email = `smoke_${Date.now()}@ruralclap.in`;
  const bad = await req("/auth/register", {
    method: "POST",
    body: { name: "Smoke Tester", email, password: "abc" },
  });
  assert.equal(bad.status, 400, "short password rejected");

  const reg = await req("/auth/register", {
    method: "POST",
    body: { name: "Smoke Tester", email, password: "secret-123" },
  });
  assert.equal(reg.status, 201, "register succeeds");
  assert.ok(reg.data.token, "register returns a token");

  const dup = await req("/auth/register", {
    method: "POST",
    body: { name: "Smoke Tester", email, password: "secret-123" },
  });
  assert.equal(dup.status, 409, "duplicate email rejected");

  const ok = await req("/auth/login", { method: "POST", body: { email, password: "secret-123" } });
  assert.equal(ok.status, 200, "login succeeds");

  const nope = await req("/auth/login", { method: "POST", body: { email, password: "wrong-password" } });
  assert.equal(nope.status, 401, "wrong password rejected");
});

/* ---------- booking integrity (#1 atomic slots, #2 cancel window) ---------- */

test("booking auto-assigns a verified professional", async () => {
  const r = await req("/bookings", {
    method: "POST",
    token: customerToken,
    body: {
      serviceId: svcId,
      slotDate: tomorrow,
      slotTime: "09:00",
      locality: "Gangapur Road", // Amit Deshmukh's seeded coverage area
      address: "42 Shivaji Nagar, Gangapur Road",
      paymentMethod: "cod",
    },
  });
  assert.equal(r.status, 201, "booking created");
  assert.ok(r.data.booking.provider_id, "a professional was assigned");
});

test("same pro + slot is rejected atomically (no double-booking)", async () => {
  const first = await req("/bookings", {
    method: "POST",
    token: customerToken,
    body: { serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "14:00", address: "1 College Road", paymentMethod: "cod" },
  });
  assert.equal(first.status, 201, "first booking wins the slot");

  const second = await req("/bookings", {
    method: "POST",
    token: customerToken,
    body: { serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "14:00", address: "2 College Road", paymentMethod: "cod" },
  });
  assert.equal(second.status, 409, "second booking for the same slot is refused");
});

test("cancel enforces the 2-hour free-cancellation window", async () => {
  // Far-future booking → free cancellation.
  const future = await req("/bookings", {
    method: "POST",
    token: customerToken,
    body: { serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "16:00", address: "3 College Road", paymentMethod: "cod" },
  });
  assert.equal(future.status, 201, "future booking created");
  const cancelled = await req(`/bookings/${future.data.booking.id}/cancel`, { method: "POST", token: customerToken });
  assert.equal(cancelled.status, 200, "future booking cancels freely");
  assert.equal(cancelled.data.booking.status, "cancelled");

  // Booking less than 2 hours from the slot → the server must refuse.
  const soon = new Date(Date.now() + 60 * 60 * 1000);
  const near = await queryFn(
    `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price, payment_status, payment_method)
     VALUES ($1,$2,$3,$4,$5,$6,'Ambad','Test 4 Ambad','confirmed',500,'pending','cod') RETURNING id`,
    [`RC-SMOKE-${Date.now().toString(36).toUpperCase()}`, customerId, svcId, proId, localDate(soon), localTime(soon)]
  );
  const late = await req(`/bookings/${near.rows[0].id}/cancel`, { method: "POST", token: customerToken });
  assert.equal(late.status, 400, "late cancel refused");
  assert.match(late.data.error, /2 hours/i, "refusal explains the window");
});

/* ---------- security (#3 role from DB, #4 rate limit) ---------- */

test("admin role is enforced from the database, not the JWT claim", async () => {
  // Real customer token → 403 (role checked in DB).
  const customerHit = await req("/admin/stats", { token: customerToken });
  assert.equal(customerHit.status, 403, "customer token cannot hit admin");

  // Forged token claiming role=admin for the same customer id → still 403.
  const { JWT_SECRET } = await import("../auth.mjs");
  const jwt = (await import("jsonwebtoken")).default;
  const forged = jwt.sign({ id: customerId, role: "admin", name: "Hacker", email: "customer@ruralclap.in" }, JWT_SECRET, { expiresIn: "1h" });
  const forgedHit = await req("/admin/stats", { token: forged });
  assert.equal(forgedHit.status, 403, "forged admin claim is not trusted");

  // Real admin token → 200.
  const adminHit = await req("/admin/stats", { token: adminToken });
  assert.equal(adminHit.status, 200, "admin token works");
});

test("refund endpoint guards its inputs", async () => {
  // COD booking → 400 (nothing to refund).
  const cod = await queryFn(`SELECT id FROM bookings WHERE payment_method = 'cod' LIMIT 1`);
  const codRefund = await req(`/admin/bookings/${cod.rows[0].id}/refund`, { method: "POST", token: adminToken });
  assert.equal(codRefund.status, 400, "COD bookings cannot be refunded");

  // Paid card booking with no Razorpay keys configured → 503, not a silent success.
  const paid = await queryFn(`SELECT id FROM bookings WHERE payment_method = 'card' AND payment_status = 'paid' LIMIT 1`);
  if (paid.rowCount > 0) {
    const refund = await req(`/admin/bookings/${paid.rows[0].id}/refund`, { method: "POST", token: adminToken });
    assert.equal(refund.status, 503, "refund without gateway keys fails loudly");
  }
});

test("admin manages services and pros pick their offerings", async () => {
  // Non-admin cannot create services.
  const forbidden = await req("/admin/services", { method: "POST", token: customerToken, body: { name: "Nope", categoryId: catId, price: 100, durationMinutes: 60 } });
  assert.equal(forbidden.status, 403, "customers cannot create services");

  // Admin creates a service; it appears in the public catalog.
  const created = await req("/admin/services", {
    method: "POST",
    token: adminToken,
    body: { name: "Smoke Test Geyser Repair", categoryId: catId, price: 999, durationMinutes: 90, popular: true, commissionPercent: 10 },
  });
  assert.equal(created.status, 201, "service created");
  const id = created.data.service.id;
  const listed = await req("/services");
  assert.ok(listed.data.some((s) => s.id === id), "new service listed in catalog");

  // Edit price/duration.
  const edited = await req(`/admin/services/${id}`, { method: "PUT", token: adminToken, body: { price: 1299, durationMinutes: 120 } });
  assert.equal(edited.status, 200, "service updated");
  assert.equal(edited.data.service.price, 1299);

  // Deactivate → gone from catalog and detail page, but still listed for admins.
  const off = await req(`/admin/services/${id}/active`, { method: "POST", token: adminToken, body: { active: false } });
  assert.equal(off.status, 200, "service deactivated");
  const after = await req("/services");
  assert.ok(!after.data.some((s) => s.id === id), "deactivated service hidden from catalog");
  const detail = await req(`/services/${created.data.service.slug}`);
  assert.equal(detail.status, 404, "deactivated service detail is gone");
  const adminList = await req("/admin/services", { token: adminToken });
  assert.ok(adminList.data.some((s) => s.id === id), "admin still sees deactivated service");

  // Pro sets their offered services.
  const stats = await req("/providers/me/stats", { token: proToken });
  assert.equal(stats.status, 200, "pro stats");
  const current = stats.data.profile.service_ids;
  const add = after.data.find((s) => !current.includes(s.id));
  assert.ok(add, "catalog has a service the pro does not offer yet");
  const set = await req("/providers/me/services", { method: "PUT", token: proToken, body: { serviceIds: [...current, add.id] } });
  assert.equal(set.status, 200, "pro services updated");
  assert.ok(set.data.service_ids.includes(add.id), "new service added to pro's list");

  // Inactive or unknown services are refused.
  const bad = await req("/providers/me/services", { method: "PUT", token: proToken, body: { serviceIds: [id] } });
  assert.equal(bad.status, 400, "deactivated service cannot be picked");
  const empty = await req("/providers/me/services", { method: "PUT", token: proToken, body: { serviceIds: [] } });
  assert.equal(empty.status, 400, "pro must keep at least one service");
});

test("admin manages master services (categories) with cascade deactivation", async () => {
  const forbidden = await req("/admin/categories", { method: "POST", token: customerToken, body: { name: "Nope" } });
  assert.equal(forbidden.status, 403, "customers cannot create master services");

  const created = await req("/admin/categories", {
    method: "POST",
    token: adminToken,
    body: {
      name: "Smoke Test Home Repair",
      nameMarathi: "घर दुरुस्ती",
      tagline: "Test master service",
      icon: "wrench",
      color: "#111111",
      sortOrder: 99,
      keywords: "smoke test repair",
    },
  });
  assert.equal(created.status, 201, "master service created");
  const cat = created.data.category;
  assert.equal(cat.slug, "smoke-test-home-repair", "slug auto-generated");
  assert.equal(cat.active, true, "new master starts live");

  const publicList = await req("/categories");
  assert.ok(publicList.data.some((c) => c.id === cat.id), "master listed publicly");

  // A service under it is bookable while the master is live.
  const svc = await req("/admin/services", {
    method: "POST",
    token: adminToken,
    body: { name: "Smoke Test Master Task", categoryId: cat.id, price: 299, durationMinutes: 60 },
  });
  assert.equal(svc.status, 201, "service created under the new master");
  const svcId = svc.data.service.id;
  const listed = await req("/services");
  assert.ok(listed.data.some((s) => s.id === svcId), "service listed while master is live");

  // Deactivating the master cascades to its services.
  const off = await req(`/admin/categories/${cat.id}/active`, { method: "POST", token: adminToken, body: { active: false } });
  assert.equal(off.status, 200, "master deactivated");
  assert.ok(off.data.services_deactivated >= 1, "cascade deactivated its services");

  const publicAfter = await req("/categories");
  assert.ok(!publicAfter.data.some((c) => c.id === cat.id), "master hidden from public list");
  const svcAfter = await req("/services");
  assert.ok(!svcAfter.data.some((s) => s.id === svcId), "its service hidden from catalog");
  const detail = await req(`/services/${svc.data.service.slug}`);
  assert.equal(detail.status, 404, "service detail gone with its master");
  const adminList = await req("/admin/categories", { token: adminToken });
  const adminCat = adminList.data.find((c) => c.id === cat.id);
  assert.ok(adminCat && adminCat.active === false, "admin still sees the deactivated master");

  // No new services under a deactivated master; its service can't come back on its own.
  const blocked = await req("/admin/services", {
    method: "POST",
    token: adminToken,
    body: { name: "Blocked Task", categoryId: cat.id, price: 199, durationMinutes: 30 },
  });
  assert.equal(blocked.status, 404, "cannot create service under deactivated master");
  const premature = await req(`/admin/services/${svcId}/active`, { method: "POST", token: adminToken, body: { active: true } });
  assert.equal(premature.status, 400, "service reactivation blocked while its master is off");

  // Reactivating the master does NOT auto-reactivate its services.
  const on = await req(`/admin/categories/${cat.id}/active`, { method: "POST", token: adminToken, body: { active: true } });
  assert.equal(on.status, 200, "master reactivated");
  assert.equal(on.data.services_deactivated, 0, "reactivation touches no services");
  const publicOn = await req("/categories");
  assert.ok(publicOn.data.some((c) => c.id === cat.id), "master back in public list");
  const svcOn = await req("/services");
  assert.ok(!svcOn.data.some((s) => s.id === svcId), "its service stays deactivated");

  // Once the master is live again, the service can be reactivated explicitly.
  const rev = await req(`/admin/services/${svcId}/active`, { method: "POST", token: adminToken, body: { active: true } });
  assert.equal(rev.status, 200, "service reactivated once its master is live");
});

test("admin manages localities with live catalog filtering", async () => {
  // Only admins can touch the coverage list.
  const forbidden = await req("/admin/localities", { token: customerToken });
  assert.equal(forbidden.status, 403, "non-admin blocked");

  // Seed serves live localities publicly.
  const before = await req("/localities");
  assert.equal(before.status, 200);
  assert.ok(Array.isArray(before.data) && before.data.length > 0, "seeded localities served");
  assert.ok(before.data.includes("Ambad"), "seeded locality present");
  const meta = await req("/meta");
  assert.ok(Array.isArray(meta.data.localities) && meta.data.localities.includes("Panchavati"), "meta exposes localities");

  // Create a new locality.
  const created = await req("/admin/localities", {
    method: "POST",
    token: adminToken,
    body: { name: "Dwarka Corner", pincode: "422013", sortOrder: 50 },
  });
  assert.equal(created.status, 201, "create locality");
  const locId = created.data.locality.id;
  assert.equal(created.data.locality.pincode, "422013");

  const withNew = await req("/localities");
  assert.ok(withNew.data.includes("Dwarka Corner"), "new locality in public list");

  // Case-insensitive duplicates are rejected.
  const dup = await req("/admin/localities", { method: "POST", token: adminToken, body: { name: "dwarka corner" } });
  assert.equal(dup.status, 400, "duplicate locality rejected");

  // Update pincode + sort order.
  const updated = await req(`/admin/localities/${locId}`, {
    method: "PUT",
    token: adminToken,
    body: { pincode: "422011", sortOrder: 51 },
  });
  assert.equal(updated.status, 200, "update locality");
  assert.equal(updated.data.locality.pincode, "422011");
  assert.equal(updated.data.locality.sort_order, 51);

  // Deactivate → hidden publicly, still visible to admins.
  const off = await req(`/admin/localities/${locId}/active`, { method: "POST", token: adminToken, body: { active: false } });
  assert.equal(off.status, 200, "deactivate locality");
  const afterOff = await req("/localities");
  assert.ok(!afterOff.data.includes("Dwarka Corner"), "deactivated locality hidden publicly");
  const adminList = await req("/admin/localities", { token: adminToken });
  assert.ok(
    adminList.data.some((l) => l.id === locId && l.active === false),
    "deactivated locality still in admin list"
  );

  // Reactivate → back in the public list.
  const on = await req(`/admin/localities/${locId}/active`, { method: "POST", token: adminToken, body: { active: true } });
  assert.equal(on.status, 200, "reactivate locality");
  const afterOn = await req("/localities");
  assert.ok(afterOn.data.includes("Dwarka Corner"), "reactivated locality public again");

  // Unknown id → 404.
  const missing = await req("/admin/localities/999999/active", { method: "POST", token: adminToken, body: { active: true } });
  assert.equal(missing.status, 404, "unknown locality 404");
});

test("pro coverage areas gate where customers can book", async () => {
  const { ringAround } = await import("../lib/geo.mjs");
  const dayAfter = localDate(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000));
  const rahul = await queryFn(`SELECT id FROM providers WHERE name = 'Rahul Wagh'`);
  const rahulId = rahul.rows[0].id;

  // Degenerate polygons are rejected before they reach the DB.
  const bad = await req("/providers/me/coverage", {
    method: "PUT",
    token: proToken,
    body: { coverage: [{ type: "Polygon", coordinates: [[[73.8, 20.0], [73.9, 20.0]]] }] },
  });
  assert.equal(bad.status, 400, "degenerate polygon rejected");

  // Rahul draws a small box around Ambad (his home base).
  const ambadRing = ringAround(20.0035, 73.816, 0.015);
  const box = { type: "Polygon", coordinates: [ambadRing] };
  const saved = await req("/providers/me/coverage", {
    method: "PUT",
    token: proToken,
    body: { coverage: [box] },
  });
  assert.equal(saved.status, 200, "coverage saved");
  assert.ok(saved.data.service_areas.includes("ambad"), "Ambad derived as covered");
  assert.ok(!saved.data.service_areas.includes("panchavati"), "Panchavati not covered");

  const sw = await queryFn(`SELECT id FROM services WHERE slug = 'switchboard-wiring'`);
  const swId = sw.rows[0].id;

  // Booking inside the drawn area → accepted, and the resolved point is stored.
  const inArea = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "09:00", locality: "Ambad", address: "1 Ambad Coverage Test", paymentMethod: "cod" },
  });
  assert.equal(inArea.status, 201, "booking inside coverage accepted");
  assert.ok(inArea.data.booking.lat, "resolved booking point stored");

  // Booking outside the drawn area → hard server block (the UI only warns first).
  const out = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "10:00", locality: "Panchavati", address: "2 Panchavati Coverage Test", paymentMethod: "cod" },
  });
  assert.equal(out.status, 400, "booking outside coverage refused");
  assert.match(out.data.error, /doesn't serve/i, "refusal names the pro");

  // Exact-address pin beats the locality centre: pin inside → accepted, pin
  // outside (even with a covered locality) → refused, bad pin → rejected.
  const pinIn = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "14:00", locality: "Ambad", lat: 20.005, lng: 73.82, address: "6 Pin In", paymentMethod: "cod" },
  });
  assert.equal(pinIn.status, 201, "pin inside coverage accepted");
  assert.ok(pinIn.data.booking.lat > 0, "exact pin stored on the booking");

  // Ambad's centre is inside Rahul's box, but this exact pin is outside it —
  // the pin must win, proving coverage is checked against the exact address.
  const pinOut = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "15:00", locality: "Ambad", lat: 20.03, lng: 73.79, address: "7 Pin Out", paymentMethod: "cod" },
  });
  assert.equal(pinOut.status, 400, "exact pin outside coverage refused despite locality centre inside");

  const badPin = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "17:00", locality: "Ambad", lat: 999, lng: 73.8, address: "8 Bad Pin", paymentMethod: "cod" },
  });
  assert.equal(badPin.status, 400, "invalid pin coordinates rejected");

  // The availability hint honours the pin too.
  const avOut = await req(`/availability?providerId=${rahulId}&date=${dayAfter}&lat=20.03&lng=73.79`);
  const avIn = await req(`/availability?providerId=${rahulId}&date=${dayAfter}&lat=20.005&lng=73.82`);
  assert.equal(avOut.data.coversLocality, false, "availability: pin outside → not covered");
  assert.equal(avIn.data.coversLocality, true, "availability: pin inside → covered");

  // Auto-match at Ambad → Rahul, the only switchboard pro covering Ambad.
  const auto = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: swId, slotDate: dayAfter, slotTime: "11:00", locality: "Ambad", address: "3 Ambad Auto", paymentMethod: "cod" },
  });
  assert.equal(auto.status, 201, "auto-match assigned a covering pro");
  assert.equal(auto.data.booking.provider_id, rahulId, "the covering pro was assigned");

  // Auto-match where nobody covers the locality → 409 with an honest message.
  const none = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: swId, slotDate: dayAfter, slotTime: "12:00", locality: "Satpur MIDC", address: "4 Satpur Auto", paymentMethod: "cod" },
  });
  assert.equal(none.status, 409, "no covering pro → 409");
  assert.match(none.data.error, /covers/i);

  // Empty coverage = serves anywhere (legacy behaviour for existing pros).
  const cleared = await req("/providers/me/coverage", { method: "PUT", token: proToken, body: { coverage: [] } });
  assert.equal(cleared.status, 200, "coverage cleared");
  const anywhere = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: swId, providerId: rahulId, slotDate: dayAfter, slotTime: "13:00", locality: "Panchavati", address: "5 Post-Clear", paymentMethod: "cod" },
  });
  assert.equal(anywhere.status, 201, "empty coverage accepts anywhere");

  // Held (suspended) pros can't change coverage.
  await queryFn(`UPDATE providers SET status = 'suspended' WHERE id = $1`, [rahulId]);
  const held = await req("/providers/me/coverage", { method: "PUT", token: proToken, body: { coverage: [box] } });
  assert.equal(held.status, 403, "held pro cannot change coverage");
  await queryFn(`UPDATE providers SET status = 'active' WHERE id = $1`, [rahulId]);
});

test("application stores the applicant's chosen catalog services", async () => {
  // The apply form picks real services (ids from the catalog), not categories.
  const catalog = await req("/services");
  assert.ok(catalog.data.length > 0, "catalog non-empty");
  const svc = catalog.data[0];

  const ok = await req("/providers/apply", {
    method: "POST",
    body: {
      name: "Smoke Applicant",
      phone: "9999988888",
      locality: "Ambad",
      experienceYears: 3,
      serviceIds: [svc.id],
    },
  });
  assert.equal(ok.status, 201, "application accepted with a valid service");
  assert.deepEqual(ok.data.provider.service_ids, [svc.id], "service_ids stored exactly as chosen");

  const empty = await req("/providers/apply", {
    method: "POST",
    body: { name: "No Services", phone: "9999977777", locality: "Nashik Road", serviceIds: [] },
  });
  assert.equal(empty.status, 400, "empty service list rejected");

  const bogus = await req("/providers/apply", {
    method: "POST",
    body: { name: "Bad Services", phone: "9999966666", locality: "CIDCO", serviceIds: [99999999] },
  });
  assert.equal(bogus.status, 400, "unknown service id rejected");
});

test("login rate limit kicks in after 10 attempts", async () => {
  let first429 = 0;
  for (let i = 1; i <= 12; i++) {
    const r = await req("/auth/login", { method: "POST", body: { email: `brute_${i}@x.in`, password: "guess" } });
    if (r.status === 429) {
      first429 = i;
      break;
    }
    assert.equal(r.status, 401, "brute attempts rejected");
  }
  assert.ok(first429 > 0, "rate limiter returns 429");
  assert.ok(first429 <= 8, `429 arrived early enough (attempt ${first429})`);
});
