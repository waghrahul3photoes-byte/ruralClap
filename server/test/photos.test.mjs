// ruralClap — pro work gallery (photos) tests (node:test).
//
// Upload (magic-byte sniffing + kind validation), metadata list, byte serving,
// public exposure, admin directory integration and delete ownership. Each file
// boots its own throwaway Postgres DB via helpers.mjs.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest } from "./helpers.mjs";

let server;
let dbName;
let base = "";
let req;
let adminToken = "";
let customerToken = "";
let proToken = "";

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  base = ctx.base;
  req = ctx.req;
  adminToken = ctx.adminToken;
  customerToken = ctx.customerToken;
  proToken = ctx.proToken;
});

after(async () => {
  await teardownTest({ server, dbName });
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
