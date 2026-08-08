import { Star } from "lucide-react";
import type { ProReview } from "../../lib/types";
import { fmtRating, initials, timeAgo } from "../../lib/utils";
import { EmptyState, Stars } from "../../components/ui";

/* ---------- pro reviews ---------- */

export default function ProReviews({ reviews, rating }: { reviews: ProReview[]; rating: number }) {
  if (reviews.length === 0) {
    return (
      <EmptyState
        icon={<Star className="h-10 w-10" />}
        title="No reviews yet"
        desc="Customers rate you after every completed job. Keep the quality up!"
      />
    );
  }
  const counts = [5, 4, 3, 2, 1].map((s) => ({
    stars: s,
    count: reviews.filter((r) => r.rating === s).length,
  }));
  const maxCount = Math.max(...counts.map((c) => c.count), 1);

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      {/* Summary */}
      <div className="h-fit rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
        <p className="text-4xl font-extrabold text-brand-950">{fmtRating(rating)}</p>
        <Stars value={Number(rating)} className="mt-1" />
        <p className="mt-1 text-xs text-slate-500">{reviews.length} reviews</p>
        <div className="mt-5 space-y-2">
          {counts.map((c) => (
            <div key={c.stars} className="flex items-center gap-2 text-xs">
              <span className="w-3 font-bold text-slate-500">{c.stars}</span>
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-900/8">
                <div
                  className="h-full rounded-full bg-amber-400"
                  style={{ width: `${(c.count / maxCount) * 100}%` }}
                />
              </div>
              <span className="w-4 text-right text-slate-400">{c.count}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Review list */}
      <div className="space-y-3">
        {reviews.map((r) => (
          <div key={r.id} className="rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-xs font-extrabold text-brand-800">
                  {initials(r.customer_name)}
                </span>
                <div>
                  <p className="text-sm font-bold text-brand-950">{r.customer_name}</p>
                  <p className="text-[11px] text-slate-400">{timeAgo(r.created_at)}</p>
                </div>
              </div>
              <Stars value={r.rating} />
            </div>
            {r.comment ? <p className="mt-3 text-sm leading-relaxed text-slate-600">“{r.comment}”</p> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
