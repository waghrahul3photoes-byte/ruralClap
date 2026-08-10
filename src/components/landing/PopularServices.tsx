import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { Service } from "../../lib/types";
import ServiceCard from "../ServiceCard";
import { SectionHeading, Spinner } from "../ui";

/* Trending services strip (needs the popular fetch from the page). */
export function PopularServices({ popular, loading }: { popular: Service[]; loading: boolean }) {
  return (
    <section className="bg-white/70 py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <SectionHeading
            eyebrow="Trending this week"
            title="Popular in Nashik"
            desc="Nashik ke sabse zyada booked services — summers ke liye AC, weddings ke liye beauty."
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {popular.slice(0, 8).map((s) => (
              <ServiceCard key={s.id} service={s} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
