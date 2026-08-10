import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Images, MapPin, ShieldCheck } from "lucide-react";
import type { Provider, ProviderPhoto } from "../lib/types";
import { api } from "../lib/api";
import { photoUrl } from "../lib/photos";
import { Badge, Button, Stars } from "./ui";
import { fmtRating, initials } from "../lib/utils";

export const AVATAR_GRADIENTS = [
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
  covers,
}: {
  provider: Provider;
  onBook?: (provider: Provider) => void;
  bookLabel?: string;
  /** true/false = the customer's area is covered/not covered; null/undefined = unknown. */
  covers?: boolean | null;
}) {
  const g = AVATAR_GRADIENTS[provider.id % AVATAR_GRADIENTS.length];

  // Self-contained thumbnail strip: fetch the tiny metadata list (no bytes),
  // then render <img> thumbnails straight off the cached bytes endpoint.
  // Photo ids are monotonic, so the highest id is the latest upload.
  const [photos, setPhotos] = useState<ProviderPhoto[]>([]);
  const latest = [...photos].sort((a, b) => b.id - a.id)[0];
  useEffect(() => {
    let alive = true;
    api<ProviderPhoto[]>(`/providers/${provider.id}/photos`)
      .then((p) => alive && setPhotos(p.slice(0, 4)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [provider.id]);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft transition-shadow hover:shadow-lift sm:flex-row sm:items-center">
      {latest ? (
        <img
          src={photoUrl(latest.provider_id, latest.id)}
          alt={`${provider.name} latest work`}
          loading="lazy"
          className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-sm ring-1 ring-brand-900/10"
        />
      ) : (
        <div
          className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${g} text-base font-extrabold text-white`}
        >
          {initials(provider.name)}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-[15px] font-bold text-brand-950">
            <Link to={`/pro/${provider.id}`} className="transition-colors hover:text-brand-700 hover:underline">
              {provider.name}
            </Link>
          </h4>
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
          {covers === true ? (
            <Badge className="bg-emerald-100 text-emerald-700">
              <MapPin className="h-3 w-3" /> Serves your area
            </Badge>
          ) : covers === false ? (
            <Badge className="bg-slate-100 text-slate-500">
              <MapPin className="h-3 w-3" /> Outside your area
            </Badge>
          ) : null}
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
        {photos.length > 0 ? (
          <div className="mt-3 flex items-center gap-2">
            <Images className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <div className="flex gap-1.5 overflow-hidden">
              {photos.map((p) => (
                <img
                  key={p.id}
                  src={photoUrl(p.provider_id, p.id)}
                  alt={`${p.kind} work photo`}
                  loading="lazy"
                  className="h-12 w-16 rounded-lg object-cover ring-1 ring-brand-900/10 transition-transform hover:scale-105"
                />
              ))}
            </div>
          </div>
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
