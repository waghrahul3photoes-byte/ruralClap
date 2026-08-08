// ruralClap — Postgres pool + schema/seed bootstrap.
import pg from "pg";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const { Pool } = pg;

// PostgreSQL returns NUMERIC (OID 1700) columns as strings; parse them to real
// numbers so rating / commission_percent arrive as numbers across the API.
pg.types.setTypeParser(1700, (v) => parseFloat(v));

export const DEFAULT_DB_URL = "postgres://postgres:postgres@localhost:5432/ruralclap";

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL || DEFAULT_DB_URL,
  max: 10,
  connectionTimeoutMillis: 6000,
  idleTimeoutMillis: 30000,
});

export const query = (text, params) => pool.query(text, params);

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Ensures the database is reachable, schema is applied and seed data exists.
 * Retries for a short window so it tolerates Postgres still booting.
 */
function tryStartLocalPostgres() {
  // Best-effort convenience for the local dev sandbox: if we are using the default
  // local connection and Postgres is down, try to start the system service.
  if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("localhost")) return;
  try {
    execSync("service postgresql start || pg_ctlcluster 14 main start", {
      stdio: "ignore",
      timeout: 15000,
    });
  } catch {
    /* ignore */
  }
}

export async function ensureDb() {
  const maxAttempts = Number(process.env.DB_RETRY || 12);
  let lastErr;
  let triedStart = false;
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      await pool.query("SELECT 1");
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      if (i === 3 && !triedStart) {
        triedStart = true;
        tryStartLocalPostgres();
      }
      if (i === maxAttempts) {
        throw new Error(
          `PostgreSQL unreachable at ${process.env.DATABASE_URL || DEFAULT_DB_URL} after ${maxAttempts} tries. ` +
            `Start it with: service postgresql start && su postgres -c "createdb ruralclap" — or set DATABASE_URL. (${e.message})`
        );
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  const schema = readFileSync(path.join(here, "schema.sql"), "utf8");
  await pool.query(schema);

  const { seed, seedDemo } = await import("./seed.mjs");
  const counts = await seed();
  // Demo accounts/bookings/reviews use public credentials — never seed them into
  // a production database. SEED_DEMO=1 forces demo data even in production (e.g.
  // a staging box); SEED_DEMO=0 disables it in dev.
  const wantDemo =
    process.env.SEED_DEMO !== undefined
      ? process.env.SEED_DEMO !== "0"
      : process.env.NODE_ENV !== "production";
  if (wantDemo) {
    const demoCounts = await seedDemo();
    Object.assign(counts, demoCounts);
  }
  return counts;
}
