// Shared bootstrap for the API test suites (node:test).
//
// Each test file gets its OWN throwaway Postgres database (unique per process)
// with the schema + seed applied, plus an in-process Express API — the dev
// database is never touched. `bootstrapTest()` returns the running context;
// `teardownTest()` closes the server and drops the database.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

export const PG = { host: "localhost", user: "postgres", password: "postgres" };
export const PG_ENV = { ...process.env, PGPASSWORD: PG.password };

export const pad = (n) => String(n).padStart(2, "0");
export const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const localTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const tomorrow = localDate(new Date(Date.now() + 24 * 60 * 60 * 1000));

export async function bootstrapTest() {
  const dbName = `ruralclap_test_${process.pid}_${Date.now().toString(36)}`;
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
    execSync(`createdb -h ${PG.host} -U ${PG.user} ${dbName}`, { env: PG_ENV, stdio: "pipe" });
  } catch (e) {
    throw new Error(`createdb failed: ${e.stderr?.toString().trim() || e.message}`);
  }
  process.env.DATABASE_URL = `postgres://${PG.user}:${PG.password}@${PG.host}:5432/${dbName}`;
  process.env.NODE_ENV = "development";

  const { ensureDb, query } = await import("../db.mjs");
  await ensureDb(); // schema + seed (+ demo accounts)

  const { createApp } = await import("../index.mjs");
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const req = async (path, { method = "GET", body, token } = {}) => {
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
  };

  // Demo accounts share password "password123" (see seed.mjs seedDemo()).
  const admin = await req("/auth/login", {
    method: "POST",
    body: { email: "admin@ruralclap.in", password: "password123" },
  });
  const customer = await req("/auth/login", {
    method: "POST",
    body: { email: "customer@ruralclap.in", password: "password123" },
  });
  const pro = await req("/auth/login", {
    method: "POST",
    body: { email: "pro@ruralclap.in", password: "password123" },
  });
  assert.equal(admin.status, 200, "admin demo login");
  assert.equal(customer.status, 200, "customer demo login");
  assert.equal(pro.status, 200, "pro demo login");

  const svc = await query(`SELECT id FROM services WHERE slug = 'ac-service'`);
  const amit = await query(`SELECT id FROM providers WHERE name = 'Amit Deshmukh'`);
  const cat = await query(`SELECT id FROM categories ORDER BY sort_order, id LIMIT 1`);
  assert.ok(svc.rowCount > 0 && amit.rowCount > 0 && cat.rowCount > 0, "seed catalog present");

  return {
    server,
    dbName,
    base,
    req,
    query,
    adminToken: admin.data.token,
    customerToken: customer.data.token,
    proToken: pro.data.token,
    customerId: customer.data.user.id,
    svcId: svc.rows[0].id,
    proId: amit.rows[0].id,
    catId: cat.rows[0].id,
  };
}

export async function teardownTest({ server, dbName }) {
  if (server) await new Promise((resolve) => server.close(resolve));
  const { pool } = await import("../db.mjs");
  await pool.end();
  try {
    execSync(`dropdb -h ${PG.host} -U ${PG.user} --if-exists ${dbName}`, { env: PG_ENV, stdio: "ignore" });
  } catch {
    /* cleanup is best-effort; a leftover temp DB is harmless */
  }
}
