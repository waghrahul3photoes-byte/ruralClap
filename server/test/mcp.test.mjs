// ruralClap — MCP server tests (node:test).
//
// Drives the real /mcp endpoint with the official @modelcontextprotocol/sdk
// client over Streamable HTTP, exactly like Claude Desktop / ChatGPT would.
// Covers: session creation with a JWT, customer tool flows (search, saved
// addresses, book/list/cancel), the role-isolation boundary (a customer can
// never call a pro tool), the pro job lifecycle including the arrival-OTP
// no-leak rule, and the auth failure paths (no token, bogus token, unknown
// session id). Each file boots its own throwaway Postgres DB via helpers.mjs.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { bootstrapTest, localDate, teardownTest } from "./helpers.mjs";

let server;
let dbName;
let req;
let customerToken = "";
let proToken = "";
let svcId = 0;
let rahulId = 0;
let mcpUrl = "";

// Day-after-tomorrow so the seeded demo slots never collide.
const later = localDate(new Date(Date.now() + 2 * 86400000));
let slotMinute = 0;
const nextSlot = () => {
  slotMinute += 1;
  return `${String(10 + Math.floor(slotMinute / 60)).padStart(2, "0")}:${String(slotMinute % 60).padStart(2, "0")}`;
};

const openClients = [];

/** Open an MCP session. Pass token = null to exercise the unauthenticated path. */
async function connect(token) {
  const client = new Client({ name: "ruralclap-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: token ? { headers: { Authorization: `Bearer ${token}` } } : {},
  });
  await client.connect(transport);
  openClients.push(client);
  return client;
}

async function closeAllClients() {
  await Promise.allSettled(openClients.splice(0).map((c) => c.close()));
}

async function callTool(client, name, args = {}) {
  const r = await client.callTool({ name, arguments: args });
  const text = (r.content && r.content[0] && r.content[0].text) || "";
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* non-JSON text */
  }
  return { isError: Boolean(r.isError), text, data };
}

async function toolNames(client) {
  const { tools } = await client.listTools();
  return tools.map((t) => t.name);
}

/** Book a live job with the demo pro (Rahul covers Ambad) via the REST API. */
async function makeBooking() {
  const created = await req("/bookings", {
    method: "POST",
    token: customerToken,
    body: {
      serviceId: svcId,
      providerId: rahulId,
      slotDate: later,
      slotTime: nextSlot(),
      locality: "Ambad",
      address: "12 Vishwakarma Heights, Ambad",
      paymentMethod: "cod",
    },
  });
  assert.equal(created.status, 201, "booking created for the MCP flow");
  return created.data.booking.id;
}

before(async () => {
  const ctx = await bootstrapTest();
  server = ctx.server;
  dbName = ctx.dbName;
  req = ctx.req;
  customerToken = ctx.customerToken;
  proToken = ctx.proToken;
  svcId = ctx.svcId;
  const rahul = await ctx.query(`SELECT id FROM providers WHERE name = 'Rahul Wagh'`);
  rahulId = rahul.rows[0].id;
  mcpUrl = `http://127.0.0.1:${server.address().port}/mcp`;
});

after(async () => {
  await closeAllClients();
  await teardownTest({ server, dbName });
});

describe("MCP — customer session", () => {
  test("connects with a JWT and exposes the full tool set", async () => {
    const client = await connect(customerToken);
    const names = await toolNames(client);
    for (const expected of [
      "customer_search_services",
      "customer_book_service",
      "customer_confirm_arrival",
      "customer_list_addresses",
      "pro_view_jobs",
      "pro_update_job_status",
      "pro_request_payout",
    ]) {
      assert.ok(names.includes(expected), `tool ${expected} advertised`);
    }
    assert.ok(names.length >= 24, `expected 24 tools, got ${names.length}`);
  });

  test("customer_search_services returns the catalog through the session", async () => {
    const client = await connect(customerToken);
    const r = await callTool(client, "customer_search_services", {});
    assert.equal(r.isError, false);
    assert.ok(Array.isArray(r.data), "services is an array");
    assert.ok(r.data.some((s) => s.id === svcId), "seed service present");
  });

  test("saved-address round trip via MCP", async () => {
    const client = await connect(customerToken);
    const saved = await callTool(client, "customer_save_address", {
      label: "Home",
      address: "12 Vishwakarma Heights, Ambad",
      locality: "Ambad",
    });
    assert.equal(saved.isError, false, `save failed: ${saved.text}`);
    const addressId = saved.data.address.id;

    const listed = await callTool(client, "customer_list_addresses", {});
    assert.equal(listed.isError, false);
    assert.ok(listed.data.some((a) => a.id === addressId), "saved address listed");

    const deleted = await callTool(client, "customer_delete_address", { addressId });
    assert.equal(deleted.isError, false, `delete failed: ${deleted.text}`);
    const afterDelete = await callTool(client, "customer_list_addresses", {});
    assert.ok(!afterDelete.data.some((a) => a.id === addressId), "address removed");
  });

  test("book → list → cancel through MCP", async () => {
    const client = await connect(customerToken);
    const booked = await callTool(client, "customer_book_service", {
      serviceId: svcId,
      providerId: rahulId,
      slotDate: later,
      slotTime: nextSlot(),
      locality: "Ambad",
      address: "12 Vishwakarma Heights, Ambad",
      paymentMethod: "cod",
    });
    assert.equal(booked.isError, false, `booking failed: ${booked.text}`);
    const bookingId = booked.data.booking.id;

    const listed = await callTool(client, "customer_list_bookings", {});
    assert.equal(listed.isError, false);
    assert.ok(listed.data.some((b) => b.id === bookingId), "booking listed");

    const cancelled = await callTool(client, "customer_cancel_booking", { bookingId });
    assert.equal(cancelled.isError, false, `cancel failed: ${cancelled.text}`);
    const after = await callTool(client, "customer_list_bookings", {});
    const row = after.data.find((b) => b.id === bookingId);
    assert.equal(row.status, "cancelled", "booking cancelled");
  });

  test("role isolation: a customer cannot invoke pro tools", async () => {
    const client = await connect(customerToken);
    const r = await callTool(client, "pro_view_jobs", {});
    assert.equal(r.isError, true);
    assert.match(r.text, /don't have permission/i);
  });
});

describe("MCP — pro session", () => {
  test("job lifecycle: view, start, arrival gate, no OTP leak", async () => {
    const bookingId = await makeBooking();
    const client = await connect(proToken);

    const jobs = await callTool(client, "pro_view_jobs", {});
    assert.equal(jobs.isError, false);
    assert.ok(jobs.data.some((b) => b.id === bookingId), "job visible to the pro");
    // OTP internals must never leave the API — not even through MCP.
    assert.ok(!jobs.text.includes("arrival_otp_hash"), "no OTP hash in the job list");
    assert.ok(!jobs.text.includes("_otp_"), "no OTP internals in the job list");

    const started = await callTool(client, "pro_update_job_status", {
      bookingId,
      status: "in_progress",
    });
    assert.equal(started.isError, false, `start failed: ${started.text}`);
    assert.ok(!started.text.includes("arrival_otp_hash"), "no OTP hash in the start response");

    // The customer gets the 6-digit code by SMS; a wrong code must be rejected.
    const wrong = await callTool(client, "customer_confirm_arrival", {
      bookingId,
      code: "000000",
    });
    assert.equal(wrong.isError, true, "wrong code must fail");
  });

  test("stats, payouts and notifications respond", async () => {
    const client = await connect(proToken);
    const stats = await callTool(client, "pro_view_stats", {});
    assert.equal(stats.isError, false);
    assert.ok("completed" in stats.data, "stats carry job counts");

    const payouts = await callTool(client, "pro_view_payouts", {});
    assert.equal(payouts.isError, false);
    assert.ok(Array.isArray(payouts.data.payouts), "payouts list present");

    const notifications = await callTool(client, "pro_view_notifications", {});
    assert.equal(notifications.isError, false);
  });

  test("pro_request_payout either pays out or reports an insufficient balance", async () => {
    const client = await connect(proToken);
    const r = await callTool(client, "pro_request_payout", { amount: 100 });
    if (!r.isError) {
      assert.ok(r.data.payout && r.data.payout.amount >= 100, "payout created");
    } else {
      assert.match(r.text, /balance|withdrawal/i, "rejected with a balance error");
    }
  });
});

describe("MCP — auth and session safety", () => {
  test("connecting without a token is rejected", async () => {
    await assert.rejects(connect(null), /401|authentication|unauthorized/i);
  });

  test("connecting with a bogus token is rejected", async () => {
    await assert.rejects(connect("not-a-real-jwt"), /401|authentication|unauthorized/i);
  });

  test("an unknown session id gets a 404", async () => {
    const res = await fetch(`${mcpUrl}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Mcp-Session-Id": "00000000-0000-0000-0000-000000000000",
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    assert.equal(res.status, 404);
  });
});
