// REST API entry — mounts the per-domain route modules (see ./routes) under /api.
import { Router } from "express";
import catalog from "./routes/catalog.mjs";
import auth from "./routes/auth.mjs";
import bookings from "./routes/bookings.mjs";
import payments from "./routes/payments.mjs";
import providers from "./routes/providers.mjs";
import proMe from "./routes/pro/me.mjs";
import proPhotos from "./routes/pro/photos.mjs";
import adminEarnings from "./routes/admin/earnings.mjs";
import adminCatalog from "./routes/admin/catalog.mjs";
import adminOps from "./routes/admin/ops.mjs";
import promos from "./routes/promos.mjs";
import notifications from "./routes/notifications.mjs";
import addresses from "./routes/addresses.mjs";
import { authRequired, requireRole } from "./auth.mjs";

export const api = Router();
// The /providers/me/* routers are mounted before providers.mjs so "me" always
// wins over the /providers/:id catch-all below it.
api.use(catalog, auth, bookings, payments, proPhotos, proMe, providers, promos, notifications, addresses);

// Everything mounted under /admin is admin-only — the guard runs once here,
// so the per-domain routers never repeat it. (Separate use() call: Express
// only treats the first arg as a mount path when nothing precedes it.)
api.use(
  "/admin",
  authRequired,
  requireRole("admin"),
  adminEarnings,
  adminCatalog,
  adminOps
);
