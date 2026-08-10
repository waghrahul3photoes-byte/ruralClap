// ruralClap — admin console tests (node:test).
//
// Role enforcement (DB-backed, forged tokens), refund input guards, and the
// admin catalog management flows (services, master services/categories with
// cascade deactivation, localities). Each file boots its own throwaway
// Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest, tomorrow } from "./helpers.mjs";

let server;
let dbName;
let base = "";
let req;
let adminToken = "";
let customerToken = "";
let proToken = "";
let customerId = 0;
let svcId = 0;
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
  catId = ctx.catId;
  queryFn = ctx.query;
});

after(async () => {
  await teardownTest({ server, dbName });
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

/* ---------- admin booking management ---------- */

describe("admin booking management", () => {
  test("admin drives booking status and payment reconciliation", async () => {
    const b = await req("/bookings", {
      method: "POST",
      token: customerToken,
      body: { serviceId: svcId, slotDate: tomorrow, slotTime: "14:00", address: "55 Admin Ops, Nashik", paymentMethod: "cod" },
    });
    assert.equal(b.status, 201, "booking created");
    const bid = b.data.booking.id;
    assert.equal(b.data.booking.status, "confirmed", "starts confirmed");

    // Customers can't touch the admin queue.
    const denied = await req(`/admin/bookings/${bid}/status`, {
      method: "POST",
      token: customerToken,
      body: { status: "completed" },
    });
    assert.equal(denied.status, 403, "customer blocked from admin status");

    // Invalid statuses are rejected outright.
    const invalid = await req(`/admin/bookings/${bid}/status`, {
      method: "POST",
      token: adminToken,
      body: { status: "weird" },
    });
    assert.equal(invalid.status, 400, "invalid status rejected");

    // Drive the lifecycle forward.
    const started = await req(`/admin/bookings/${bid}/status`, {
      method: "POST",
      token: adminToken,
      body: { status: "in_progress" },
    });
    assert.equal(started.status, 200, "mark in progress");
    assert.equal(started.data.booking.status, "in_progress");
    const done = await req(`/admin/bookings/${bid}/status`, {
      method: "POST",
      token: adminToken,
      body: { status: "completed" },
    });
    assert.equal(done.status, 200, "mark completed");
    assert.equal(done.data.booking.status, "completed");

    // Payment reconciliation: collect, then refund-mark.
    const badPay = await req(`/admin/bookings/${bid}/payment`, {
      method: "POST",
      token: adminToken,
      body: { status: "new" },
    });
    assert.equal(badPay.status, 400, "invalid payment status rejected");
    const paid = await req(`/admin/bookings/${bid}/payment`, {
      method: "POST",
      token: adminToken,
      body: { status: "paid" },
    });
    assert.equal(paid.status, 200, "mark paid");
    assert.equal(paid.data.booking.payment_status, "paid");
    const refunded = await req(`/admin/bookings/${bid}/payment`, {
      method: "POST",
      token: adminToken,
      body: { status: "refunded" },
    });
    assert.equal(refunded.status, 200, "mark refunded");
    assert.equal(refunded.data.booking.payment_status, "refunded");

    // Unknown booking → 404.
    const missing = await req("/admin/bookings/999999/status", {
      method: "POST",
      token: adminToken,
      body: { status: "completed" },
    });
    assert.equal(missing.status, 404, "unknown booking 404");
  });
});

/* ---------- admin provider directory operations ---------- */

describe("admin provider directory operations", () => {
  test("verify, hold and commission override are admin-only and guarded", async () => {
    // A fresh applicant, linked to the applying user's account.
    const applied = await req("/providers/apply", {
      method: "POST",
      token: customerToken,
      body: { name: "Test Applicant", phone: "9999900001", locality: "Ambad", experienceYears: 4, serviceIds: [svcId] },
    });
    assert.equal(applied.status, 201, "application submitted");
    const pid = applied.data.provider.id;
    assert.equal(applied.data.provider.verified, false, "starts unverified");
    assert.equal(applied.data.provider.user_id, customerId, "linked to the applying user");

    // Customers cannot run admin actions.
    const denied = await req(`/admin/providers/${pid}/verify`, {
      method: "POST",
      token: customerToken,
      body: { verified: true },
    });
    assert.equal(denied.status, 403, "customer blocked from verify");

    // Reject then approve — approval promotes the linked user to professional.
    const rejected = await req(`/admin/providers/${pid}/verify`, {
      method: "POST",
      token: adminToken,
      body: { verified: false },
    });
    assert.equal(rejected.status, 200, "reject application");
    assert.equal(rejected.data.provider.verified, false);
    const approved = await req(`/admin/providers/${pid}/verify`, {
      method: "POST",
      token: adminToken,
      body: { verified: true },
    });
    assert.equal(approved.status, 200, "approve application");
    assert.equal(approved.data.provider.verified, true);
    const role = await queryFn(`SELECT role FROM users WHERE id = $1`, [customerId]);
    assert.equal(role.rows[0].role, "professional", "linked user promoted to professional");

    // Hold / release with validation.
    const bad = await req(`/admin/providers/${pid}/status`, {
      method: "POST",
      token: adminToken,
      body: { status: "bogus" },
    });
    assert.equal(bad.status, 400, "invalid hold status rejected");
    const held = await req(`/admin/providers/${pid}/status`, {
      method: "POST",
      token: adminToken,
      body: { status: "suspended" },
    });
    assert.equal(held.status, 200, "hold applied");
    assert.equal(held.data.provider.status, "suspended");
    const released = await req(`/admin/providers/${pid}/status`, {
      method: "POST",
      token: adminToken,
      body: { status: "active" },
    });
    assert.equal(released.status, 200, "release applied");
    assert.equal(released.data.provider.status, "active");

    // Commission override: set, reject out-of-range, clear.
    const tooBig = await req(`/admin/providers/${pid}/commission`, {
      method: "POST",
      token: adminToken,
      body: { commissionPercent: 75 },
    });
    assert.equal(tooBig.status, 400, "out-of-range commission rejected");
    const set = await req(`/admin/providers/${pid}/commission`, {
      method: "POST",
      token: adminToken,
      body: { commissionPercent: 20 },
    });
    assert.equal(set.status, 200, "commission set");
    assert.equal(Number(set.data.provider.commission_percent), 20);
    const cleared = await req(`/admin/providers/${pid}/commission`, {
      method: "POST",
      token: adminToken,
      body: { commissionPercent: null },
    });
    assert.equal(cleared.status, 200, "commission cleared");
    assert.equal(cleared.data.provider.commission_percent, null);

    // Unknown provider → 404.
    const missing = await req("/admin/providers/999999/verify", {
      method: "POST",
      token: adminToken,
      body: { verified: true },
    });
    assert.equal(missing.status, 404, "unknown provider 404");
  });
});

/* ---------- admin earnings analytics ---------- */

describe("admin earnings analytics", () => {
  test("filtered totals match the CSV export scope", async () => {
    const forbidden = await req("/admin/earnings/totals", { token: customerToken });
    assert.equal(forbidden.status, 403, "customers cannot read earnings analytics");

    const all = await req("/admin/earnings/totals", { token: adminToken });
    assert.equal(all.status, 200, "totals load");
    assert.ok(all.data.count >= 1, "seed has completed bookings");
    assert.equal(all.data.payouts, all.data.gross - all.data.fees, "payouts are the pro share");

    // Per-professional filter matches a direct sum over the same scope.
    const pro = await queryFn(`SELECT id FROM providers WHERE name = 'Rahul Wagh'`);
    const pid = pro.rows[0].id;
    const direct = await queryFn(
      `SELECT COALESCE(sum(total_price), 0)::int AS gross,
              COALESCE(sum(COALESCE(platform_fee, 0)), 0)::int AS fees,
              count(*)::int AS count
       FROM bookings WHERE status = 'completed' AND provider_id = $1`,
      [pid]
    );
    const filtered = await req(`/admin/earnings/totals?providerId=${pid}`, { token: adminToken });
    assert.equal(filtered.status, 200, "filtered totals load");
    assert.equal(filtered.data.gross, direct.rows[0].gross, "gross matches");
    assert.equal(filtered.data.fees, direct.rows[0].fees, "fees match");
    assert.equal(filtered.data.count, direct.rows[0].count, "count matches");

    // Date range with nothing in it → empty scope.
    const empty = await req("/admin/earnings/totals?from=2020-01-01&to=2020-01-02", { token: adminToken });
    assert.equal(empty.status, 200, "empty range totals load");
    assert.equal(empty.data.count, 0, "empty date range yields zero bookings");
  });

  test("all-pros CSV export carries filters and role guards", async () => {
    // Role guard: a customer token cannot export.
    const denied = await fetch(base + "/admin/earnings/export.csv", {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(denied.status, 403, "non-admin cannot export");

    // Raw fetch — the body is text, not JSON.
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

    // Date range around today keeps the admin-test booking completed earlier.
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, "0");
    const todayStr = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const ranged = await fetch(base + `/admin/earnings/export.csv?from=${todayStr}&to=${todayStr}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(ranged.status, 200, "date-filtered export loads");
    const rangedText = await ranged.text();
    assert.ok(rangedText.includes("RC-"), "today's booking stays in range");

    // Out-of-range window → headers only.
    const empty = await fetch(base + "/admin/earnings/export.csv?from=2020-01-01&to=2020-01-02", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(empty.status, 200, "empty-window export loads");
    assert.ok(!(await empty.text()).includes("RC-"), "out-of-range window excludes rows");

    // Provider filter scopes to one professional.
    const pro = await queryFn(`SELECT id FROM providers WHERE name = 'Rahul Wagh'`);
    const pid = pro.rows[0].id;
    const byPro = await fetch(base + `/admin/earnings/export.csv?providerId=${pid}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(byPro.status, 200, "provider-filtered export loads");
    const byProText = await byPro.text();
    assert.ok(byProText.includes("RC-"), "provider-filtered export has the pro's booking");

    // Totals count matches the filtered export's row count.
    const byProTotals = await fetch(base + `/admin/earnings/totals?providerId=${pid}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const pt = await byProTotals.json();
    assert.equal(pt.count, (byProText.match(/RC-/g) || []).length, "totals count equals filtered export rows");
    assert.equal(pt.gross, pt.fees + pt.payouts, "filtered gross = fees + payouts");
  });
});
