import { MapPin } from "lucide-react";

const LOCALITIES = [
  "Ambad",
  "Satpur",
  "Cidco",
  "Indira Nagar",
  "College Road",
  "Gangapur Road",
  "Mahatma Nagar",
  "Canada Corner",
  "Panchavati",
  "Nashik Road",
  "Mhasrul",
  "Wadala Naka",
];

/* Coverage band — locality count comes live from /meta via the page. */
export function CoverageSection({ locCount }: { locCount: number }) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-brand-900/10 bg-white/80 p-8 shadow-soft lg:flex-row lg:items-center">
        <div className="max-w-xl">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
            <MapPin className="h-3.5 w-3.5" /> {locCount}+ localities covered
          </p>
          <h3 className="mt-3 text-2xl font-extrabold tracking-tight text-brand-950 sm:text-3xl">
            From Ambad to Gangapur Road,
            <br className="hidden sm:block" /> we're everywhere in Nashik
          </h3>
          <p className="mt-2 text-sm text-slate-600">
            Expanding to every pincode of the city — from the MIDC belts of Satpur to the villas of Serene Meadows.
          </p>
        </div>
        <div className="flex max-w-md flex-wrap gap-2">
          {LOCALITIES.map((l) => (
            <span
              key={l}
              className="rounded-full border border-brand-900/10 bg-cream px-3 py-1.5 text-xs font-semibold text-brand-900"
            >
              {l}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
