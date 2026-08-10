// Shared money math for professionals. The "what the pro keeps" formula
// (gross minus the platform fee frozen at booking time — see KEEP_SQL) appears
// in several aggregate queries; defining it once here keeps the stats, payout
// and dashboard routes from drifting apart.
import { query } from "../db.mjs";
import { KEEP_SQL } from "../constants.mjs";

/** Completed-job money for one pro: total kept, this calendar month, fees paid. */
export async function completedEarnings(providerId) {
  const { rows } = await query(
    `SELECT
       COALESCE(sum(${KEEP_SQL}) FILTER (WHERE status = 'completed'), 0)::int AS earned,
       COALESCE(sum(${KEEP_SQL}) FILTER (WHERE status = 'completed' AND date_trunc('month', created_at) = date_trunc('month', now())), 0)::int AS this_month,
       COALESCE(sum(COALESCE(platform_fee, 0)) FILTER (WHERE status = 'completed'), 0)::int AS platform_fees
     FROM bookings WHERE provider_id = $1`,
    [providerId]
  );
  return rows[0];
}

/** Payout totals for one pro: already paid out vs. currently pending (requested + approved). */
export async function payoutSums(providerId) {
  const { rows } = await query(
    `SELECT
       COALESCE(sum(amount) FILTER (WHERE status IN ('paid','approved')), 0)::int AS withdrawn,
       COALESCE(sum(amount) FILTER (WHERE status IN ('requested','approved')), 0)::int AS pending
     FROM payouts WHERE provider_id = $1`,
    [providerId]
  );
  return rows[0];
}
