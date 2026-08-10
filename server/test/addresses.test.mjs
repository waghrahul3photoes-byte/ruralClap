// ruralClap — saved-address presets (node:test).
//
// The customer's one-tap autofill addresses: ownership-scoped CRUD, the
// 10-address cap, single-default semantics and validation. Each file boots its
// own throwaway Postgres DB via helpers.mjs.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest } from "./helpers.mjs";

let server;
let dbName;
let req;
let queryFn;
let customerToken = "";
let customerId = 0;

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
  queryFn = ctx.query;
  customerToken = ctx.customerToken;
  customerId = ctx.customerId;
});

after(async () => {
  await teardownTest({ server, dbName });
});

const create = (body, token = customerToken) =>
  req("/addresses", { method: "POST", token, body });

describe("saved addresses — CRUD + defaults", () => {
  test("auth, create, list, update, delete and single-default semantics", async () => {
    // Anonymous access is blocked.
    assert.equal((await req("/addresses")).status, 401, "anonymous list refused");
    assert.equal((await create({ label: "Home", address: "1 College Road, Nashik" }, "")).status, 401, "anonymous create refused");

    // Create: the first address becomes the default automatically.
    const home = await create({ label: "Home", locality: "College Road", address: "Flat 12, Sai Residency, College Road", landmark: "Near City Mall" });
    assert.equal(home.status, 201, "address created");
    assert.equal(home.data.address.is_default, true, "first address is default");
    const homeId = home.data.address.id;

    // A second address with isDefault:true takes over — the invariant keeps
    // exactly one default.
    const work = await create({ label: "Work", locality: "Gangapur Road", address: "Office 4, Gangapur Road", isDefault: true });
    assert.equal(work.status, 201, "work address created");
    const defaults = await queryFn(`SELECT label FROM saved_addresses WHERE is_default = TRUE AND user_id = $1`, [customerId]);
    assert.equal(defaults.rows.length, 1, "only one default exists");
    assert.equal(defaults.rows[0].label, "Work", "new default replaced the old one");

    // List returns mine, newest default first.
    const list = await req("/addresses", { token: customerToken });
    assert.equal(list.status, 200, "list loads");
    assert.equal(list.data.length, 2, "both addresses listed");
    assert.equal(list.data[0].label, "Work", "default sorts first");

    // Update persists (label, locality and pin).
    const updated = await req(`/addresses/${homeId}`, {
      method: "PUT",
      token: customerToken,
      body: { label: "Home Sweet Home", landmark: "Opposite City Mall", lat: 19.994, lng: 73.768 },
    });
    assert.equal(updated.status, 200, "address updated");
    assert.equal(updated.data.address.label, "Home Sweet Home");
    assert.equal(updated.data.address.lat, 19.994, "pin latitude persisted");
    const stored = await queryFn(`SELECT label, landmark FROM saved_addresses WHERE id = $1`, [homeId]);
    assert.equal(stored.rows[0].label, "Home Sweet Home", "update persisted");
    assert.equal(stored.rows[0].landmark, "Opposite City Mall");

    // Delete: gone, and touching it again is a 404.
    const del = await req(`/addresses/${homeId}`, { method: "DELETE", token: customerToken });
    assert.equal(del.status, 200, "address deleted");
    const touch = await req(`/addresses/${homeId}`, { method: "PUT", token: customerToken, body: { label: "X" } });
    assert.equal(touch.status, 404, "update after delete is a 404");
    const delAgain = await req(`/addresses/${homeId}`, { method: "DELETE", token: customerToken });
    assert.equal(delAgain.status, 404, "delete after delete is a 404");

    // Deleting the default promotes the newest remaining address.
    const office = await create({ label: "Office", locality: "Ambad", address: "Tower B, Ambad MIDC" });
    assert.equal(office.status, 201);
    const workId = work.data.address.id;
    const delDefault = await req(`/addresses/${workId}`, { method: "DELETE", token: customerToken });
    assert.equal(delDefault.status, 200, "default deleted");
    const promoted = await queryFn(`SELECT label FROM saved_addresses WHERE is_default = TRUE AND user_id = $1`, [customerId]);
    assert.equal(promoted.rows.length, 1, "a new default was promoted");
    assert.equal(promoted.rows[0].label, "Office", "newest remaining address promoted");
  });
});

describe("saved addresses — ownership isolation", () => {
  test("a customer can only see and touch their own addresses", async () => {
    const other = await req("/auth/register", {
      method: "POST",
      body: { name: "Second Customer", email: "second@ruralclap.in", password: "password123" },
    });
    assert.equal(other.status, 201, "second customer registered");
    const otherToken = other.data.token;

    const otherList = await req("/addresses", { token: otherToken });
    assert.equal(otherList.status, 200);
    assert.equal(otherList.data.length, 0, "the second customer sees no one else's addresses");

    // The first customer's address is invisible and untouchable to them.
    const mine = await create({ label: "Home", locality: "College Road", address: "42 College Road, Nashik" });
    const mineId = mine.data.address.id;
    const stolen = await req(`/addresses/${mineId}`, { method: "PUT", token: otherToken, body: { label: "Hijacked" } });
    assert.equal(stolen.status, 404, "cannot update another user's address");
    const stolenDel = await req(`/addresses/${mineId}`, { method: "DELETE", token: otherToken });
    assert.equal(stolenDel.status, 404, "cannot delete another user's address");
    const stillThere = await queryFn(`SELECT 1 FROM saved_addresses WHERE id = $1`, [mineId]);
    assert.equal(stillThere.rowCount, 1, "address untouched by the stranger");
  });
});

describe("saved addresses — validation + cap", () => {
  test("rejects bad input and enforces the 10-address cap", async () => {
    // Missing address.
    const noAddr = await create({ label: "Home" });
    assert.equal(noAddr.status, 400, "address required");
    // Over-long label.
    const longLabel = await create({ label: "x".repeat(41), address: "1 College Road, Nashik" });
    assert.equal(longLabel.status, 400, "label capped at 40 characters");
    // Non-integer id.
    const badId = await req("/addresses/abc", { method: "PUT", token: customerToken, body: { label: "X" } });
    assert.equal(badId.status, 400, "non-integer id refused");

    // Cap: the customer already has Office + Home (2) → 8 more fit, the 11th
    // is refused with a friendly message.
    for (let i = 0; i < 8; i++) {
      const r = await create({ label: `Addr ${i}`, locality: "Ambad", address: `Flat ${i}, Test Street, Nashik` });
      assert.equal(r.status, 201, `address ${i} within the cap`);
    }
    const over = await create({ label: "Too many", locality: "Ambad", address: "Flat 99, Overflow Street, Nashik" });
    assert.equal(over.status, 400, "cap enforced");
    assert.match(over.data.error, /up to 10/, "cap message is friendly");
  });
});
