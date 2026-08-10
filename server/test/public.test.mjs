// Standalone API tests — every test here is fully self-contained: the public
// catalog, auth flows and the login rate limit. They share no state with the
// smoke suite, so they live in their own file (each test file boots its own
// throwaway database via helpers.mjs and runs in its own process).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { bootstrapTest, teardownTest } from "./helpers.mjs";

let server;
let dbName;
let req;

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
});

after(async () => {
  await teardownTest({ server, dbName });
});

test("public catalog is served", async () => {
  const cats = await req("/categories");
  const svcs = await req("/services");
  assert.equal(cats.status, 200);
  assert.equal(svcs.status, 200);
  assert.ok(Array.isArray(cats.data) && cats.data.length > 0, "categories non-empty");
  assert.ok(Array.isArray(svcs.data) && svcs.data.length > 0, "services non-empty");
});

test("search finds services and professionals by keyword", async () => {
  // Empty query → empty result, not an error.
  const blank = await req("/search");
  assert.equal(blank.status, 200, "search with no query is fine");
  assert.deepEqual(blank.data, { services: [], providers: [] }, "no query → nothing");

  // A known service keyword hits the catalog (name / Marathi / keywords / category).
  const byService = await req("/search?q=ac");
  assert.equal(byService.status, 200, "service search");
  assert.ok(Array.isArray(byService.data.services) && byService.data.services.length > 0, "service results returned");
  assert.ok(byService.data.services.some((s) => s.slug === "ac-service"), "AC service matched by keyword");

  // A professional's name hits the provider directory.
  const byPro = await req("/search?q=Rahul");
  assert.equal(byPro.status, 200, "professional search");
  assert.ok(byPro.data.providers.some((p) => p.name.includes("Rahul")), "Rahul matched by name");

  // No matches → empty arrays.
  const none = await req("/search?q=zzzz-no-such-thing");
  assert.equal(none.status, 200);
  assert.deepEqual(none.data, { services: [], providers: [] }, "no matches → empty");
});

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
