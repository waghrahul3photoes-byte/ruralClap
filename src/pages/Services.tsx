import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, SlidersHorizontal } from "lucide-react";
import { api } from "../lib/api";
import type { Category, Service } from "../lib/types";
import ServiceCard from "../components/ServiceCard";
import { EmptyState, Spinner } from "../components/ui";

export default function Services() {
  const [params, setParams] = useSearchParams();
  const activeCategory = params.get("category") || "";
  const query = params.get("q") || "";

  const [categories, setCategories] = useState<Category[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState(query);

  useEffect(() => {
    (async () => {
      try {
        const search = new URLSearchParams();
        if (activeCategory) search.set("category", activeCategory);
        if (query) search.set("q", query);
        const [cats, svcs] = await Promise.all([
          api<Category[]>("/categories"),
          api<Service[]>(`/services?${search.toString()}`),
        ]);
        setCategories(cats);
        setServices(svcs);
      } finally {
        setLoading(false);
      }
    })();
  }, [activeCategory, query]);

  const apply = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    apply({ q: searchInput.trim(), category: "" });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 max-w-2xl">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-600">
          Nashik · All services
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-brand-950 sm:text-4xl">
          Book a home service
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Fixed prices, verified professionals, 30-day warranty on every service.
        </p>
      </div>

      {/* Search */}
      <form onSubmit={onSubmit} className="mb-6 flex max-w-xl items-center gap-2 rounded-2xl border border-brand-900/10 bg-white p-2 shadow-soft">
        <Search className="ml-2 h-5 w-5 shrink-0 text-brand-600" />
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search services… e.g. AC service, mehndi, plumber"
          className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
        />
        <button
          type="submit"
          className="rounded-xl bg-brand-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          Search
        </button>
      </form>

      {/* Category chips */}
      <div className="no-scrollbar mb-8 flex gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => apply({ category: "", q: query })}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all ${
            !activeCategory
              ? "bg-brand-800 text-white shadow-soft"
              : "border border-brand-900/10 bg-white text-slate-600 hover:border-brand-600"
          }`}
        >
          All categories
        </button>
        {categories.map((c) => (
          <button
            key={c.slug}
            onClick={() => apply({ category: c.slug, q: query })}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all ${
              activeCategory === c.slug
                ? "bg-brand-800 text-white shadow-soft"
                : "border border-brand-900/10 bg-white text-slate-600 hover:border-brand-600"
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {loading ? (
        <Spinner />
      ) : services.length === 0 ? (
        <EmptyState
          icon={<SlidersHorizontal className="h-10 w-10" />}
          title="No services found"
          desc="Try a different search term or category — or become a pro and add this service to Nashik!"
        />
      ) : (
        <>
          <p className="mb-4 text-sm font-semibold text-slate-500">
            {services.length} service{services.length > 1 ? "s" : ""}
            {activeCategory ? ` in ${categories.find((c) => c.slug === activeCategory)?.name ?? activeCategory}` : ""}
            {query ? ` for "${query}"` : ""}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {services.map((s) => (
              <ServiceCard key={s.id} service={s} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
