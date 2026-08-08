import { BadgeCheck, MapPin, ShieldCheck } from "lucide-react";
import type { Provider } from "../lib/types";
import { Badge, Button, Stars } from "./ui";
import { fmtRating, initials } from "../lib/utils";

const AVATAR_GRADIENTS = [
  "from-emerald-500 to-teal-700",
  "from-amber-500 to-orange-700",
  "from-sky-500 to-blue-700",
  "from-rose-500 to-pink-700",
  "from-violet-500 to-purple-700",
];

export default function ProviderCard({
  provider,
  onBook,
  bookLabel = "Book",
}: {
  provider: Provider;
  onBook?: (provider: Provider) => void;
  bookLabel?: string;
}) {
  const g = AVATAR_GRADIENTS[provider.id % AVATAR_GRADIENTS.length];

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft transition-shadow hover:shadow-lift sm:flex-row sm:items-center">
      <div
        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${g} text-base font-extrabold text-white`}
      >
        {initials(provider.name)}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-[15px] font-bold text-brand-950">{provider.name}</h4>
          {provider.verified ? (
            <Badge className="bg-emerald-100 text-emerald-700">
              <BadgeCheck className="h-3 w-3" /> Verified
            </Badge>
          ) : (
            <Badge className="bg-amber-100 text-amber-700">
              <ShieldCheck className="h-3 w-3" /> Under review
            </Badge>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
            {fmtRating(provider.rating)} <Stars value={Number(provider.rating)} />
            <span className="text-slate-500">({provider.reviews_count})</span>
          </span>
          <span>{provider.experience_years}+ yrs exp</span>
          <span>{provider.jobs_done.toLocaleString("en-IN")}+ jobs</span>
          {provider.locality ? (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" /> {provider.locality}
            </span>
          ) : null}
        </div>
        {provider.bio ? (
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500">{provider.bio}</p>
        ) : null}
      </div>

      {onBook ? (
        <Button variant="outline" size="sm" onClick={() => onBook(provider)} className="shrink-0">
          {bookLabel}
        </Button>
      ) : null}
    </div>
  );
}
