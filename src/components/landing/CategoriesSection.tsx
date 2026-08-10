import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { Category } from "../../lib/types";
import { track } from "../../lib/analytics";
import { CATEGORY_ICONS, DEFAULT_ICON } from "../../lib/constants";
import { formatINR } from "../../lib/utils";
import { SectionHeading, Spinner } from "../ui";

/* Browse-by-category grid (needs the catalog fetch from the page). */
export function CategoriesSection({ categories, loading }: { categories: Category[]; loading: boolean }) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="flex items-end justify-between gap-4">
        <SectionHeading
          eyebrow="Browse by category"
          title="What do you need done?"
          desc="10 service categories, 37 services — fixed prices in ₹, no haggling."
        />
        <Link
          to="/services"
          className="hidden shrink-0 items-center gap-1 text-sm font-bold text-brand-700 transition-colors hover:text-brand-900 sm:inline-flex"
        >
          View all <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {loading ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {categories.map((c) => {
            const Icon = CATEGORY_ICONS[c.icon] || DEFAULT_ICON;
            return (
              <Link
                key={c.slug}
                to={`/services?category=${c.slug}`}
                onClick={() => track("category_click", { category: c.slug })}
                className="group rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
              >
                <span
                  className="flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110"
                  style={{ backgroundColor: `${c.color}1f`, color: c.color }}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-bold leading-snug text-brand-950">{c.name}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {c.service_count} services · from{" "}
                  <span className="font-semibold text-brand-700">
                    {c.starting_price ? formatINR(c.starting_price) : "—"}
                  </span>
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
