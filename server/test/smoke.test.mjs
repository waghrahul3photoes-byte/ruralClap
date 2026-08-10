// ruralClap — API smoke tests (node:test).
//
// The interdependent flows that share one throwaway database: booking
// integrity, security, admin catalog management, coverage gating, pro photos,
// promos, notifications and earnings. The throwaway-DB bootstrap + demo logins
// live in helpers.mjs; the standalone tests (public catalog, auth, rate limit)
// live in public.test.mjs. Run with: npm test   (node --test server/test/)

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, localDate, localTime, pad, teardownTest, tomorrow } from "./helpers.mjs";

let server;
let dbName;
let base = "";
let req;
let adminToken = "";
let customerToken = "";
let proToken = "";
let customerId = 0;
let svcId = 0;
let proId = 0;
let catId = 0;
let queryFn;

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  base = ctx.base;
  req = ctx.req;
  adminToken = ctx.adminToken;
  customerToken = ctx.customerToken;
  proToken = ctx.proToken;
  customerId = ctx.customerId;
  svcId = ctx.svcId;
  proId = ctx.proId;
  catId = ctx.catId;
  queryFn = ctx.query;
});

after(async () => {
  await teardownTest({ server, dbName });
});

/* ---------- booking integrity (#1 atomic slots, #2 cancel window) ---------- */

describe("booking integrity", () => {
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
});

/* ---------- security ---------- */

describe("security & refunds", () => {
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
});

/* ---------- admin catalog management ---------- */

describe("admin catalog management", () => {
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
});

/* ---------- coverage gating & become-pro ---------- */

describe("coverage gating & applications", () => {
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
});

/* ---------- pro photos ---------- */

describe("pro photos", () => {
test("pro work photos: upload, list, fetch bytes, delete (Postgres bytea)", async () => {
  // 1×1 transparent PNG — tiny but valid (magic bytes must pass sniffing).
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );
  const rawUpload = (kind, body, extra = {}) =>
    fetch(base + "/providers/me/photos", {
      method: "POST",
      headers: {
        "Content-Type": "image/png",
        "X-Photo-Kind": kind,
        Authorization: `Bearer ${proToken}`,
        ...extra,
      },
      body,
    });

  // Upload accepted; metadata returned without bytes.
  const up = await rawUpload("before", PNG);
  assert.equal(up.status, 201, "photo upload accepted");
  const uploaded = (await up.json()).photo;
  assert.equal(uploaded.kind, "before");
  assert.equal(uploaded.mime, "image/png");
  assert.ok(!("bytes" in uploaded), "metadata response carries no bytes");

  // Bad kind and non-image bodies are refused.
  const badKind = await rawUpload("during", PNG);
  assert.equal(badKind.status, 400, "invalid kind rejected");
  const garbage = await rawUpload("after", Buffer.from("definitely not an image"));
  assert.equal(garbage.status, 400, "non-image bytes rejected");

  // The pro sees their own photo (with provider_id for building public URLs).
  const mine = await req("/providers/me/photos", { token: proToken });
  assert.equal(mine.status, 200, "pro gallery list");
  const myPhoto = mine.data.find((p) => p.id === uploaded.id);
  assert.ok(myPhoto, "pro sees own photo");
  assert.ok(myPhoto.provider_id > 0, "gallery rows carry provider_id");

  // Admin directory reflects the photo: count + latest work-photo thumbnail.
  const adminList = await req("/admin/providers", { token: adminToken });
  assert.equal(adminList.status, 200, "admin providers list");
  const proRow = adminList.data.find((p) => p.id === myPhoto.provider_id);
  assert.ok(proRow, "provider present in admin directory");
  assert.ok(proRow.photo_count >= 1, "admin sees photo count");
  assert.equal(proRow.latest_photo_id, uploaded.id, "admin sees latest photo id");

  // Service listing attaches top-pro work-photo refs (array, possibly empty).
  const svcList = await req("/services");
  assert.equal(svcList.status, 200, "services list");
  assert.ok(
    svcList.data.length > 0 && Array.isArray(svcList.data[0].top_provider_photos),
    "services carry top_provider_photos"
  );

  // Public metadata list + bytes endpoint serve the photo to anyone.
  const pub = await req(`/providers/${myPhoto.provider_id}/photos`);
  assert.ok(pub.data.some((p) => p.id === uploaded.id), "public metadata list exposes photo");

  // Public professional profile: no contact details, offers its services.
  const pubPro = await req(`/providers/${myPhoto.provider_id}`);
  assert.equal(pubPro.status, 200, "public pro profile");
  assert.ok(pubPro.data.name, "profile carries name");
  assert.ok(Array.isArray(pubPro.data.services), "profile carries offered services");
  assert.equal(typeof pubPro.data.has_coverage, "boolean", "profile carries coverage flag");
  assert.ok(Array.isArray(pubPro.data.coverage), "profile carries coverage polygons");
  assert.ok(!("phone" in pubPro.data), "profile omits contact details");

  // Booking pin-map coverage endpoint serves the same polygons by provider id.
  const cov = await req(`/coverage?providerId=${myPhoto.provider_id}`);
  assert.equal(cov.status, 200, "coverage endpoint");
  assert.ok(Array.isArray(cov.data.coverage), "coverage endpoint returns polygons array");

  // Bulk coverage check: per-pro verdicts by pin and by locality.
  const covPin = await req(
    `/coverage/check?providerIds=${myPhoto.provider_id}&lat=19.994&lng=73.768`
  );
  assert.equal(covPin.status, 200, "bulk coverage check by pin");
  assert.equal(
    typeof covPin.data.results[myPhoto.provider_id],
    "boolean",
    "bulk check returns boolean verdict per pro"
  );
  const covLoc = await req(
    `/coverage/check?providerIds=${myPhoto.provider_id}&locality=College%20Road`
  );
  assert.equal(covLoc.status, 200, "bulk coverage check by locality");
  assert.equal(
    typeof covLoc.data.results[myPhoto.provider_id],
    "boolean",
    "locality form returns a verdict too"
  );
  const covNone = await req(`/coverage/check?providerIds=${myPhoto.provider_id}`);
  assert.equal(covNone.status, 400, "bulk check requires a pin or locality");
  const missing = await req("/providers/999999");
  assert.equal(missing.status, 404, "unknown professional 404s");
  const bytes = await fetch(base + `/providers/${myPhoto.provider_id}/photos/${uploaded.id}`);
  assert.equal(bytes.status, 200, "bytes endpoint serves the image");
  assert.equal(bytes.headers.get("content-type"), "image/png");
  assert.equal(bytes.headers.get("cache-control"), "public, max-age=86400", "bytes cached for a day");
  const body = Buffer.from(await bytes.arrayBuffer());
  assert.ok(body.length >= PNG.length, "returned bytes match the upload");

  // Deleting someone else's photo is not possible, then the owner deletes it.
  const notMine = await req(`/providers/me/photos/${uploaded.id}`, { method: "DELETE", token: customerToken });
  assert.equal(notMine.status, 404, "another user cannot delete the photo");
  const del = await req(`/providers/me/photos/${uploaded.id}`, { method: "DELETE", token: proToken });
  assert.equal(del.status, 200, "owner deletes the photo");
  const gone = await req("/providers/me/photos", { token: proToken });
  assert.ok(!gone.data.some((p) => p.id === uploaded.id), "photo gone after delete");
  const goneBytes = await fetch(base + `/providers/${myPhoto.provider_id}/photos/${uploaded.id}`);
  assert.equal(goneBytes.status, 404, "deleted photo 404s on bytes fetch");
});
});

/* ---------- promo codes ---------- */

describe("promos", () => {
test("promo codes: admin CRUD, validation and booking discount", async () => {
  // Admin creates a 10% code with a per-user limit and a total usage cap.
  const created = await req("/admin/promos", {
    method: "POST",
    token: adminToken,
    body: { code: "RC10", kind: "percent", value: 10, perUserLimit: 1, usageLimit: 5 },
  });
  assert.equal(created.status, 201, "admin creates a promo code");
  const promoId = created.data.promo.id;

  const dup = await req("/admin/promos", {
    method: "POST", token: adminToken,
    body: { code: "RC10", kind: "percent", value: 5 },
  });
  assert.equal(dup.status, 400, "duplicate code rejected");

  const list = await req("/admin/promos", { token: adminToken });
  assert.ok(list.data.some((p) => p.code === "RC10"), "promo appears in the admin list");

  // Flat code with a minimum booking value — covers min + flat kind.
  const flat = await req("/admin/promos", {
    method: "POST", token: adminToken,
    body: { code: "RC50", kind: "flat", value: 50, minBookingValue: 2000 },
  });
  assert.equal(flat.status, 201, "admin creates a flat code");

  // Customers validate against their order amount (auth required, rate-limited).
  const valid = await req("/promos/validate", {
    method: "POST", token: customerToken, body: { code: "RC10", amount: 1000 },
  });
  assert.equal(valid.status, 200, "customer validates a code");
  assert.equal(valid.data.discount, 100, "10% of 1000");
  const under = await req("/promos/validate", {
    method: "POST", token: customerToken, body: { code: "RC50", amount: 1000 },
  });
  assert.equal(under.status, 400, "min booking value enforced");
  const over = await req("/promos/validate", {
    method: "POST", token: customerToken, body: { code: "RC50", amount: 3000 },
  });
  assert.equal(over.status, 200, "flat code applies over the minimum");
  assert.equal(over.data.discount, 50, "flat discount amount");
  const anon = await req("/promos/validate", {
    method: "POST", body: { code: "RC10", amount: 1000 },
  });
  assert.equal(anon.status, 401, "validation requires auth");

  // Booking with the promo: discounted total + snapshot on the booking row.
  const priceRow = await queryFn(`SELECT price FROM services WHERE id = $1`, [svcId]);
  const basePrice = Number(priceRow.rows[0].price);
  const expectedDiscount = Math.round((basePrice * 10) / 100);
  const booking = await req("/bookings", {
    method: "POST", token: customerToken,
    body: {
      serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "10:00",
      locality: "College Road", address: "12 Promo Test, College Road",
      paymentMethod: "cod", promoCode: "RC10",
    },
  });
  assert.equal(booking.status, 201, "booking with promo created");
  assert.equal(Number(booking.data.booking.total_price), basePrice - expectedDiscount, "total is discounted");
  assert.equal(booking.data.booking.promo_code, "RC10", "code snapshotted on the booking");
  assert.equal(Number(booking.data.booking.discount_amount), expectedDiscount, "discount snapshotted");
  assert.equal(Number(booking.data.booking.original_price), basePrice, "original price snapshotted");

  // Second use by the same customer is refused (per-user limit).
  const again = await req("/bookings", {
    method: "POST", token: customerToken,
    body: {
      serviceId: svcId, providerId: proId, slotDate: tomorrow, slotTime: "10:30",
      locality: "College Road", address: "13 Promo Test, College Road",
      paymentMethod: "cod", promoCode: "RC10",
    },
  });
  assert.equal(again.status, 400, "per-user limit refuses a second use");
  assert.match(again.data.error, /already used/i, "refusal explains the per-user limit");

  // Admin can deactivate the code — validation then refuses it.
  const off = await req(`/admin/promos/${promoId}/active`, {
    method: "POST", token: adminToken, body: { active: false },
  });
  assert.equal(off.status, 200, "admin deactivates the code");
  const dead = await req("/promos/validate", {
    method: "POST", token: customerToken, body: { code: "RC10", amount: 1000 },
  });
  assert.equal(dead.status, 400, "deactivated code refuses validation");
});
});

/* ---------- booking lifecycle notifications ---------- */

describe("notifications & commission", () => {
test("booking lifecycle notifications are audited end-to-end", async () => {
  // The pro's own linked provider (notifications to the pro need its user link).
  const me = await req("/providers/me", { token: proToken });
  assert.equal(me.status, 200, "pro profile resolves");
  const myProId = me.data.id;

  // No locality/pin → the coverage gate is skipped, so this works for any pro.
  const b = await req("/bookings", {
    method: "POST",
    token: customerToken,
    body: { serviceId: svcId, providerId: myProId, slotDate: tomorrow, slotTime: "12:00", address: "21 Notify Test, Nashik", paymentMethod: "cod" },
  });
  assert.equal(b.status, 201, "booking created");
  const bid = b.data.booking.id;

  // Notifications are fire-and-forget — poll the audit table for them.
  const waitForEvents = async (want) => {
    for (let i = 0; i < 30; i++) {
      const rows = await queryFn(`SELECT event, status FROM notifications WHERE booking_id = $1`, [bid]);
      const have = rows.rows.map((r) => r.event);
      if (want.every((w) => have.includes(w))) return rows.rows;
      await new Promise((r) => setTimeout(r, 200));
    }
    return (await queryFn(`SELECT event, status FROM notifications WHERE booking_id = $1`, [bid])).rows;
  };

  const created = await waitForEvents(["booking-confirmed", "new-job-assigned"]);
  assert.ok(created.some((n) => n.event === "booking-confirmed"), "customer gets booking-confirmed");
  assert.ok(created.some((n) => n.event === "new-job-assigned"), "pro gets a new-job alert");

  const start = await req(`/providers/me/bookings/${bid}/status`, {
    method: "POST", token: proToken, body: { status: "in_progress" },
  });
  assert.equal(start.status, 200, "pro starts the job");
  const started = await waitForEvents(["job-started"]);
  assert.ok(started.some((n) => n.event === "job-started"), "customer gets job-started");

  const done = await req(`/providers/me/bookings/${bid}/status`, {
    method: "POST", token: proToken, body: { status: "completed" },
  });
  assert.equal(done.status, 200, "pro completes the job");
  const finished = await waitForEvents(["job-completed"]);
  assert.ok(finished.some((n) => n.event === "job-completed"), "customer gets job-completed");

  // Without KNOCK_API_KEY every attempt is audited as skipped (dev fallback).
  const all = await queryFn(`SELECT DISTINCT status FROM notifications WHERE booking_id = $1`, [bid]);
  assert.ok(all.rows.every((r) => r.status === "skipped"), "all notifications skipped without a key");
});

test("notification centre: feed, unread count and read state", async () => {
  // The lifecycle test left booking-confirmed / job-started / job-completed for
  // the demo customer, and new-job-assigned for the demo pro.
  const feed = await req("/notifications", { token: customerToken });
  assert.equal(feed.status, 200, "feed loads");
  assert.ok(Array.isArray(feed.data) && feed.data.length > 0, "customer has feed items");
  const confirmed = feed.data.find((n) => n.event === "booking-confirmed");
  assert.ok(confirmed, "booking-confirmed is in the feed");
  assert.ok(confirmed.title && confirmed.title.length > 0, "feed item has a title");
  assert.ok(confirmed.body && confirmed.body.length > 0, "feed item has a body");
  assert.equal(confirmed.link, "/bookings", "customer notifications link to bookings");
  assert.ok(Number.isInteger(confirmed.booking_id), "feed item carries the booking id");
  assert.equal(confirmed.read, false, "new notifications are unread");

  const unread = await req("/notifications/unread-count", { token: customerToken });
  assert.equal(unread.status, 200, "unread count loads");
  assert.ok(unread.data.count >= 1, "unread count is >= 1");

  const one = await req(`/notifications/${confirmed.id}/read`, { method: "POST", token: customerToken });
  assert.equal(one.status, 200, "single notification marked read");
  const afterOne = await req("/notifications/unread-count", { token: customerToken });
  assert.equal(afterOne.data.count, unread.data.count - 1, "unread count drops by exactly one");

  const all = await req("/notifications/read", { method: "POST", token: customerToken });
  assert.equal(all.status, 200, "mark-all succeeds");
  const afterAll = await req("/notifications/unread-count", { token: customerToken });
  assert.equal(afterAll.data.count, 0, "nothing left unread");

  // Pros get their own feed with a dashboard link…
  const proFeed = await req("/notifications", { token: proToken });
  assert.equal(proFeed.status, 200);
  const proJob = proFeed.data.find((n) => n.event === "new-job-assigned");
  assert.ok(proJob, "pro sees the new-job alert");
  assert.equal(proJob.link, "/dashboard", "pro notifications link to the dashboard");

  // …and a fresh account never sees another user's rows (ownership).
  const stranger = await req("/auth/register", {
    method: "POST",
    body: { name: "Feed Stranger", email: `stranger_${Date.now()}@ruralclap.in`, password: "secret-123" },
  });
  assert.equal(stranger.status, 201, "stranger registers");
  const strangerFeed = await req("/notifications", { token: stranger.data.token });
  assert.equal(strangerFeed.status, 200);
  assert.equal(strangerFeed.data.length, 0, "stranger has no notifications");
});

test("pro notification read state persists server-side", async () => {
  // The lifecycle test booked jobs for the demo pro, so its derived feed is non-empty.
  const before = await req("/providers/me/notifications", { token: proToken });
  assert.equal(before.status, 200, "pro feed loads");
  assert.ok(before.data.length > 0, "demo pro has feed items");
  assert.ok(before.data.every((n) => n.read === false), "feed items start unread");
  assert.ok(before.data.every((n) => Number.isInteger(n.booking_id)), "feed items carry a booking id");

  const mark = await req("/providers/me/notifications/read", { method: "POST", token: proToken });
  assert.equal(mark.status, 200, "mark-all succeeds");

  const after = await req("/providers/me/notifications", { token: proToken });
  assert.equal(after.status, 200);
  assert.ok(after.data.every((n) => n.read === true), "feed items are read after marking");
});

test("per-pro commission override wins over the service default", async () => {
  const me = await req("/providers/me", { token: proToken });
  assert.equal(me.status, 200, "pro profile resolves");
  const pid = me.data.id;

  const svcRow = (await queryFn(`SELECT price, commission_percent FROM services WHERE id = $1`, [svcId])).rows[0];
  const basePrice = Number(svcRow.price);
  const svcComm = Number(svcRow.commission_percent ?? 15);

  // Set a per-pro override.
  const set = await req(`/admin/providers/${pid}/commission`, {
    method: "POST", token: adminToken, body: { commissionPercent: 10 },
  });
  assert.equal(set.status, 200, "override set");
  assert.equal(Number(set.data.provider.commission_percent), 10);

  // A booking assigned to them is charged at the override rate.
  const b1 = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: svcId, providerId: pid, slotDate: tomorrow, slotTime: "18:00", address: "21 Override Test, Nashik", paymentMethod: "cod" },
  });
  assert.equal(b1.status, 201, "booking under override created");
  assert.equal(Number(b1.data.booking.platform_fee), Math.round((basePrice * 10) / 100), "fee uses the pro override");

  // Clear the override → the service default applies again.
  const clear = await req(`/admin/providers/${pid}/commission`, {
    method: "POST", token: adminToken, body: { commissionPercent: null },
  });
  assert.equal(clear.status, 200, "override cleared");
  assert.equal(clear.data.provider.commission_percent, null);

  const b2 = await req("/bookings", {
    method: "POST", token: customerToken,
    body: { serviceId: svcId, providerId: pid, slotDate: tomorrow, slotTime: "18:30", address: "22 Override Test, Nashik", paymentMethod: "cod" },
  });
  assert.equal(b2.status, 201, "booking after clear created");
  assert.equal(
    Number(b2.data.booking.platform_fee),
    Math.round((basePrice * svcComm) / 100),
    "fee falls back to the service default"
  );

  // The stats endpoint exposes the per-booking breakdown for completed jobs
  // (the lifecycle test completed a job for this pro).
  const stats = await req("/providers/me/stats", { token: proToken });
  assert.equal(stats.status, 200, "stats load");
  assert.ok(Array.isArray(stats.data.job_history), "stats carries a per-booking history");
  assert.ok(stats.data.job_history.length >= 1, "completed jobs appear in history");
  for (const r of stats.data.job_history) {
    assert.ok(r.service_name && r.booking_code, "history row has service + code");
    assert.ok(Number.isInteger(r.platform_fee) && r.platform_fee >= 0, "history row has a fee");
    assert.ok(Number(r.total_price) >= Number(r.platform_fee), "keep amount is never negative");
    assert.ok(r.customer_name && r.address, "history row has customer + address for the detail view");
  }

  // The full earnings history is downloadable as CSV (raw fetch — the body is text, not JSON).
  const csvRes = await fetch(base + "/providers/me/earnings/export.csv", {
    headers: { Authorization: `Bearer ${proToken}` },
  });
  assert.equal(csvRes.status, 200, "csv export loads");
  assert.match(csvRes.headers.get("content-type") || "", /text\/csv/, "csv content type");
  const csvText = await csvRes.text();
  assert.ok(csvText.includes("Booking Code") && csvText.includes("You Kept (INR)"), "csv has headers");
  assert.ok(csvText.includes("RC-"), "csv includes a booking row");

  // Admins get the same export across all pros — with pro names.
  const adminCsv = await fetch(base + "/admin/earnings/export.csv", {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminCsv.status, 200, "admin csv loads");
  assert.match(adminCsv.headers.get("content-type") || "", /text\/csv/, "admin csv content type");
  const adminCsvText = await adminCsv.text();
  assert.ok(
    adminCsvText.includes("Professional") && adminCsvText.includes("Pro Kept (INR)"),
    "admin csv has headers"
  );
  assert.ok(adminCsvText.includes("RC-"), "admin csv includes a booking row");

  // Role guard: a customer token cannot export.
  const denied = await fetch(base + "/admin/earnings/export.csv", {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(denied.status, 403, "non-admin cannot export");

  // Filters: a date range around today still includes the lifecycle booking…
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const todayStr = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const ranged = await fetch(base + `/admin/earnings/export.csv?from=${todayStr}&to=${todayStr}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(ranged.status, 200, "date-filtered export loads");
  const rangedText = await ranged.text();
  assert.ok(rangedText.includes("RC-"), "today's booking stays in range");

  // …an out-of-range window returns headers only…
  const empty = await fetch(base + "/admin/earnings/export.csv?from=2020-01-01&to=2020-01-02", {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(empty.status, 200, "empty-window export loads");
  assert.ok(!(await empty.text()).includes("RC-"), "out-of-range window excludes rows");

  // …and a provider filter scopes to that professional's bookings.
  const byPro = await fetch(base + `/admin/earnings/export.csv?providerId=${pid}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(byPro.status, 200, "provider-filtered export loads");
  const byProText = await byPro.text();
  assert.ok(byProText.includes("RC-"), "provider-filtered export has the pro's booking");

  // Filtered totals: mirror the export scope and filters.
  const totalsRes = await fetch(base + "/admin/earnings/totals", {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(totalsRes.status, 200, "totals load");
  const totals = await totalsRes.json();
  assert.equal(totals.gross, totals.fees + totals.payouts, "gross = fees + payouts");
  assert.ok(Number.isInteger(totals.gross) && Number.isInteger(totals.fees), "totals are integers");
  assert.ok(totals.count >= 1, "totals count includes bookings");

  // Provider filter flows into totals — the count matches the filtered export's rows.
  const byProTotals = await fetch(base + `/admin/earnings/totals?providerId=${pid}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const pt = await byProTotals.json();
  assert.ok(pt.count >= 1, "provider-filtered totals keep the pro's bookings");
  assert.ok(pt.count <= totals.count, "provider-filtered totals are a subset");
  assert.equal(pt.gross, pt.fees + pt.payouts, "filtered gross = fees + payouts");
  assert.equal(pt.count, (byProText.match(/RC-/g) || []).length, "totals count equals filtered export rows");

  // Out-of-range window zeroes the totals.
  const emptyTotals = await fetch(base + "/admin/earnings/totals?from=2020-01-01&to=2020-01-02", {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const et = await emptyTotals.json();
  assert.equal(et.count, 0, "empty window totals count is zero");
  assert.equal(et.gross, 0, "empty window totals gross is zero");

  // Role guard: a customer token cannot see totals.
  const deniedTotals = await fetch(base + "/admin/earnings/totals", {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(deniedTotals.status, 403, "non-admin cannot see totals");
});
});

/* ---------- pagination caps ---------- */

describe("pagination caps", () => {
test("customer bookings list is capped at 100 rows", async () => {
  // Bulk-insert 102 completed bookings for the customer with explicitly
  // staggered created_at (0001 newest → 0102 oldest), so ordering is
  // deterministic regardless of id assignment order. Distinct slot times too;
  // the live-slot unique index only guards confirmed/in_progress anyway.
  await queryFn(
    `INSERT INTO bookings (booking_code, user_id, service_id, provider_id, slot_date, slot_time, locality, address, status, total_price, payment_status, payment_method, created_at)
     SELECT 'RC-CAP-' || LPAD(g::text, 4, '0'), $1, $2, $3,
            (CURRENT_DATE + 30)::date,
            to_char((time '00:00' + g * interval '1 minute'), 'HH24:MI'),
            'College Road', 'Cap test address ' || g, 'completed', 500, 'paid', 'cod',
            now() - (g - 1) * interval '1 second'
     FROM generate_series(1, 102) AS g`,
    [customerId, svcId, proId]
  );
  const list = await req("/bookings", { token: customerToken });
  assert.equal(list.status, 200, "bookings list loads");
  assert.equal(list.data.length, 100, "list is capped at 100");
  assert.equal(list.data[0].booking_code, "RC-CAP-0001", "newest bulk row is first");
  assert.ok(!list.data.some((b) => b.booking_code === "RC-CAP-0102"), "oldest bulk row is beyond the cap");
});
});
