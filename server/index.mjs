// ruralClap — single-process server.
// Dev: Express + Vite middleware (HMR off, per Freebuff) → one port serves UI + API.
// Prod: serves built ./dist + API on the same port.
// createApp() is exported so the API smoke tests can boot the router without
// the static-file serving middleware or a listening socket.
import express from "express";
import helmet from "helmet";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer as createViteServer } from "vite";
import { api } from "./api.mjs";
import { ensureDb, pool } from "./db.mjs";
import { startReminderLoop } from "./lib/reminders.mjs";
import { createMcpRouter } from "./mcp/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const isProd = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT || 3000);

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  // Security headers: clickjacking (frame-ancestors), MIME sniffing, referrer
  // policy, etc. The CSP is hand-tuned for what the app actually loads — the
  // Razorpay checkout script, the Google Maps script, and OSM map tiles — so
  // payments and the coverage map keep working.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "https://*.razorpay.com", "https://maps.googleapis.com"],
          connectSrc: ["'self'", "https://*.razorpay.com", "https://maps.googleapis.com"],
          imgSrc: [
            "'self'", "data:", "blob:",
            "https://tile.openstreetmap.org",
            "https://maps.googleapis.com", "https://maps.gstatic.com",
          ],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
          frameSrc: ["https://*.razorpay.com"],
          frameAncestors: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
    })
  );
  app.use(express.json({ limit: "1mb" }));

  // REST API
  app.use("/api", api);

  // MCP — AI agents (Claude, ChatGPT, custom assistants) acting as a customer
  // or professional. Same JWT auth as the web app; mounted after express.json
  // so the Streamable HTTP transport gets a pre-parsed body.
  app.use("/mcp", createMcpRouter(app));

  // Central error handler: async route rejections (wrapped in api.mjs) land here.
  // Details stay in the dev logs; production gets a generic message.
  app.use("/api", (err, _req, res, _next) => {
    console.error("[ruralclap] API error:", err);
    res.status(err.status || 500).json({
      error: isProd ? "Something went wrong. Please try again." : (err.message || "Something went wrong."),
    });
  });

  return app;
}

async function main() {
  const app = createApp();

  let vite;
  if (isProd) {
    app.use(express.static(path.join(root, "dist")));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(root, "dist", "index.html")));
  } else {
    vite = await createViteServer({
      root,
      appType: "spa",
      server: { middlewareMode: true, hmr: false },
    });
    app.use(vite.middlewares);
  }

  // Database: schema + seed (idempotent). Fails fast with a clear message.
  try {
    const counts = await ensureDb();
    console.log("[ruralclap] database ready:", JSON.stringify(counts));
  } catch (e) {
    console.error("[ruralclap] FATAL: ", e.message);
    if (vite) await vite.close();
    process.exit(1);
  }

  // Slot reminders (~24h before the slot): periodic, idempotent sweep. Only
  // the real server starts it — tests import createApp() and never run main(),
  // so the loop can't touch throwaway test databases.
  startReminderLoop();

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`[ruralclap] ${isProd ? "production" : "dev"} server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async () => {
    server.close();
    if (vite) await vite.close();
    await pool.end();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

// Only listen when run directly (node server/index.mjs) — tests import createApp().
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error("[ruralclap] failed to start:", e);
    process.exit(1);
  });
}
