import { ShieldCheck } from "lucide-react";
import { TRUST_POINTS } from "../../lib/constants";
import { SectionHeading } from "../ui";

/* Dark "why ruralClap" trust band. */
export function TrustSection() {
  return (
    <section className="relative overflow-hidden bg-brand-950 py-16">
      <div className="pointer-events-none absolute inset-0 bg-dots opacity-10" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Why ruralClap"
          title="Home services you can trust"
          desc="We obsess over trust — because a stranger entering your home is a big deal."
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_POINTS.map((t) => (
            <div key={t.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <ShieldCheck className="h-7 w-7 text-amber-400" />
              <h3 className="mt-3 text-[15px] font-bold text-white">{t.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-brand-200/80">{t.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
