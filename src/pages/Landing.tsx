import { useEffect, useState } from "react";
import { useFetch } from "../lib/useFetch";
import type { Category, Service } from "../lib/types";
import { Hero } from "../components/landing/Hero";
import { CategoriesSection } from "../components/landing/CategoriesSection";
import { PopularServices } from "../components/landing/PopularServices";
import { HowItWorks } from "../components/landing/HowItWorks";
import { TrustSection } from "../components/landing/TrustSection";
import { CoverageSection } from "../components/landing/CoverageSection";
import { ProCta } from "../components/landing/ProCta";

/* Landing page — fetches the catalog/meta once, then composes the sections in
 * src/components/landing. Each section owns its own markup and interactions. */
export default function Landing() {
  const { data: categories, loading: catsLoading } = useFetch<Category[]>("/categories");
  const { data: popular, loading: popsLoading } = useFetch<Service[]>("/services?popular=1");
  const { data: meta } = useFetch<{ localities: string[] }>("/meta");
  const [locCount, setLocCount] = useState(12);

  // Live locality count from the admin-managed coverage list (fallback 12).
  useEffect(() => {
    if (meta && Array.isArray(meta.localities) && meta.localities.length > 0) {
      setLocCount(meta.localities.length);
    }
  }, [meta]);

  const loading = catsLoading || popsLoading;

  return (
    <div>
      <Hero />
      <CategoriesSection categories={categories ?? []} loading={loading} />
      <PopularServices popular={popular ?? []} loading={loading} />
      <HowItWorks />
      <TrustSection />
      <CoverageSection locCount={locCount} />
      <ProCta />
    </div>
  );
}
