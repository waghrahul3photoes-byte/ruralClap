// ruralClap — DB bootstrap CLI. Run with: bun run db:setup (or node server/db-cli.mjs)
import { ensureDb } from "./db.mjs";

try {
  const counts = await ensureDb();
  console.log("[ruralclap] database ready:", JSON.stringify(counts));
  process.exit(0);
} catch (e) {
  console.error("[ruralclap] db setup failed:", e.message);
  process.exit(1);
}
