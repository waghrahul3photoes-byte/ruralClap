// REST API entry — mounts the per-domain route modules (see ./routes) under /api.
import { Router } from "express";
import catalog from "./routes/catalog.mjs";
import auth from "./routes/auth.mjs";
import bookings from "./routes/bookings.mjs";
import payments from "./routes/payments.mjs";
import providers from "./routes/providers.mjs";
import admin from "./routes/admin.mjs";

export const api = Router();
api.use(catalog, auth, bookings, payments, providers, admin);
