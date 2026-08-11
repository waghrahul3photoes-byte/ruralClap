// ruralClap MCP server — lets AI agents act as a customer or a professional.
//
// One protocol endpoint, two personas: the persona comes from the same JWT
// the web app issues at login. A session only exists after a valid Bearer
// token creates it, and every tool call is executed by proxying to the *real*
// Express routes (callApi) with a freshly-signed token — one business logic,
// two surfaces, and the tools can never drift from the REST API.
//
// Security model (v1):
//  - Sessions are bound at connect time to a DB-verified user (role + account
//    existence re-checked, mirroring requireRole's trust-the-DB philosophy:
//    a demoted or deleted user loses MCP access the moment the change lands).
//  - Each tool declares the roles allowed to call it; a customer session can
//    never invoke a pro tool (and vice versa).
//  - Money moves (payouts) reuse the existing payoutLimiter + balance checks
//    that the REST routes already enforce.
//  - Session IDs are unguessable UUIDs minted only after valid auth, so a
//    leaked id alone grants nothing.
//
// Transport note: the SDK's Protocol allows ONE transport per server instance
// ("Already connected"), so each session gets its own McpServer — registration
// is synchronous and cheap (24 tools).
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { query } from "../db.mjs";
import { verifyToken, signToken } from "../auth.mjs";
import { CUSTOMER_TOOLS, PRO_TOOLS } from "./tools.mjs";

const ALL_TOOLS = [...CUSTOMER_TOOLS, ...PRO_TOOLS];

export function createMcpRouter(app) {
  // sessionId -> { user }      the DB-verified principal bound at connect time
  const sessions = new Map();
  // sessionId -> { server, transport }   one McpServer per session (see above)
  const connections = new Map();
  // Lazily-created loopback listener used to proxy tool calls onto the API.
  let loopback = null;

  const api = Router();

  const bearerToken = (req) => {
    const header = req.headers.authorization || "";
    return header.startsWith("Bearer ") ? header.slice(7) : null;
  };

  async function authenticate(req) {
    const token = bearerToken(req);
    if (!token) return null;
    let claims;
    try {
      claims = verifyToken(token);
    } catch {
      return null;
    }
    // Role + existence come from the DB, never from the (up to 30-day-old) JWT.
    const { rows } = await query(`SELECT id, role FROM users WHERE id = $1`, [claims.id]);
    if (rows.length === 0) return null;
    return {
      id: rows[0].id,
      role: rows[0].role,
      name: claims.name || null,
      email: claims.email || null,
    };
  }

  // Execute a tool's mapped request against the real API. The loopback server
  // wraps the SAME Express app the MCP endpoint rides on, and we re-mint a
  // token for the session's user — the route's own authRequired/role guards
  // and business logic run exactly as they do for the web app.
  async function callApi(user, method, path, body) {
    if (!loopback) {
      const srv = app.listen(0, "127.0.0.1");
      await new Promise((resolve) => srv.once("listening", resolve));
      srv.unref(); // never hold the process open on its own (tests rely on this)
      loopback = srv;
    }
    const res = await fetch(`http://127.0.0.1:${loopback.address().port}/api${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${signToken(user)}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* non-JSON body (e.g. empty) */
    }
    return { status: res.status, data };
  }

  const toolError = (text) => ({ content: [{ type: "text", text }], isError: true });

  function newSessionServer() {
    const srv = new McpServer({ name: "ruralclap", version: "1.0.0" });
    for (const def of ALL_TOOLS) {
      srv.tool(def.name, def.description, def.schema, async (args, extra) => {
        const session = sessions.get(extra.sessionId);
        if (!session) {
          return toolError("Not authenticated — connect with Authorization: Bearer <your token> first.");
        }
        if (!def.roles.includes(session.user.role)) {
          return toolError("You don't have permission to do that.");
        }
        const { method, path, body } = def.call(args);
        const r = await callApi(session.user, method, path, body);
        if (r.status >= 400) {
          return toolError(
            `API error (${r.status}): ${(r.data && (r.data.error || r.data.message)) || "request failed"}`
          );
        }
        return { content: [{ type: "text", text: JSON.stringify(r.data, null, 2) }] };
      });
    }
    return srv;
  }

  api.post("/", async (req, res) => {
    const sessionId = req.headers["mcp-session-id"];
    if (sessionId) {
      const conn = connections.get(sessionId);
      if (!conn) return res.status(404).json({ error: "Unknown session." });
      return conn.transport.handleRequest(req, res, req.body);
    }

    const user = await authenticate(req);
    if (!user) {
      return res.status(401).json({
        error: "Authentication required — send Authorization: Bearer <your token> with the request.",
      });
    }

    const srv = newSessionServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sid) => {
        connections.set(sid, { server: srv, transport });
        sessions.set(sid, { user });
      },
    });
    await srv.connect(transport);
    return transport.handleRequest(req, res, req.body);
  });

  api.get("/", async (req, res) => {
    const conn = connections.get(req.headers["mcp-session-id"]);
    if (!conn) return res.status(404).json({ error: "Unknown session." });
    return conn.transport.handleRequest(req, res);
  });

  api.delete("/", async (req, res) => {
    const conn = connections.get(req.headers["mcp-session-id"]);
    if (!conn) return res.status(404).json({ error: "Unknown session." });
    connections.delete(req.headers["mcp-session-id"]);
    sessions.delete(req.headers["mcp-session-id"]);
    await conn.transport.close();
    await conn.server.close().catch(() => {});
    res.status(200).json({ ok: true });
  });

  return api;
}
