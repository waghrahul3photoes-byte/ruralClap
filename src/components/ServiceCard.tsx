import { Link } from "react-router-dom";
import { ArrowUpRight, Clock, Users } from "lucide-react";
import type { Service } from "../lib/types";
import { CATEGORY_ICONS, DEFAULT_ICON } from "../lib/constants";
import { formatINR } from "../lib/utils";
import { photoUrl } from "../lib/photos";

export default function ServiceCard({ service }: { service: Service }) {
  const Icon = CATEGORY_ICONS[service.category_icon] || DEFAULT_ICON;
  const tint = service.category_color || "#2c714b";

  return (
    <Link
      to={`/service/${service.slug}`}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-brand-900/8 bg-white p-5 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
    >
      <div className="mb-4 flex items-start justify-between">
        <span
          className="flex h-11 w-11 items-center justify-center rounded-xl"
          style={{ backgroundColor: `${tint}1f`, color: tint }}
        >
          <Icon className="h-5 w-5" />
        </span>
        <ArrowUpRight className="h-5 w-5 text-slate-300 transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand-700" />
      </div>

      <h3 className="flex items-center gap-2 text-[15px] font-bold leading-snug text-brand-950">
        <span className="min-w-0">{service.name}</span>
        {service.popular ? (
          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
            Popular
          </span>
        ) : null}
      </h3>
      {service.name_marathi ? (
        <p className="mt-0.5 font-marathi text-xs text-slate-500">{service.name_marathi}</p>
      ) : null}

      {service.top_provider_photos && service.top_provider_photos.length > 0 ? (
        <div className="mt-3 flex items-center gap-2.5">
          <div className="flex -space-x-2.5">
            {service.top_provider_photos.slice(0, 3).map((t) => (
              <img
                key={`${t.provider_id}-${t.photo_id}`}
                src={photoUrl(t.provider_id, t.photo_id)}
                alt="Top pro work sample"
                loading="lazy"
                className="h-9 w-12 rounded-lg object-cover shadow-sm ring-2 ring-white transition-transform duration-300 hover:z-10 hover:scale-105"
              />
            ))}
          </div>
          <span className="text-[11px] font-medium leading-tight text-slate-500">Work from top pros</span>
        </div>
      ) : null}

      <div className="mt-auto pt-4">
        <p className="text-xl font-extrabold text-brand-800">
          {formatINR(service.price)}
          <span className="ml-1 text-xs font-medium text-slate-500">{service.unit}</span>
        </p>
        <div className="mt-2 flex items-center gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {service.duration_minutes} min
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" />
            {service.provider_count} pros
          </span>
        </div>
      </div>
    </Link>
  );
}
