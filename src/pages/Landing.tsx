import { useEffect, useState } from "react";
import { api } from "../lib/api";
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
  const [categories, setCategories] = useState<Category[]>([]);
  const [popular, setPopular] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [locCount, setLocCount] = useState(12);

  useEffect(() => {
    (async () => {
      try {
        const [cats, pops] = await Promise.all([api<Category[]>("/categories"), api<Service[]>("/services?popular=1")]);
        setCategories(cats);
        setPopular(pops);
      } catch {
        // surface nothing; page still renders shell
      } finally {
        setLoading(false);
      }
      // Live locality count from the admin-managed coverage list.
      try {
        const meta = await api<{ localities: string[] }>("/meta");
        if (Array.isArray(meta.localities) && meta.localities.length > 0) {
          setLocCount(meta.localities.length);
        }
      } catch {
        /* keep the fallback count */
      }
    })();
  }, []);

  return (
    <div>
      <Hero />
      <CategoriesSection categories={categories} loading={loading} />
      <PopularServices popular={popular} loading={loading} />
      <HowItWorks />
      <TrustSection />
      <CoverageSection locCount={locCount} />
      <ProCta />
    </div>
  );
}
