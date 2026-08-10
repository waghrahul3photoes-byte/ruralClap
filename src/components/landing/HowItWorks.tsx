import { BadgeCheck, HandCoins, Search } from "lucide-react";
import { SectionHeading } from "../ui";

const STEPS = [
  {
    icon: <Search className="h-6 w-6" />,
    step: "01",
    title: "Pick a service & slot",
    desc: "Choose from fixed-price services, pick your professional and a time slot that suits you.",
  },
  {
    icon: <BadgeCheck className="h-6 w-6" />,
    step: "02",
    title: "Verified pro arrives",
    desc: "A background-checked, trained professional reaches your doorstep — masked number, tracked visit.",
  },
  {
    icon: <HandCoins className="h-6 w-6" />,
    step: "03",
    title: "Pay after service",
    desc: "Pay by cash or UPI only after the job is done. Not happy? 30-day warranty & easy refunds.",
  },
];

/* Static three-step explainer. */
export function HowItWorks() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <SectionHeading
        eyebrow="How it works"
        title="Book in 60 seconds, service at your door"
        desc="No phone calls, no quotes, no waiting. Just three simple steps."
      />
      <div className="grid gap-5 md:grid-cols-3">
        {STEPS.map((s) => (
          <div
            key={s.step}
            className="relative overflow-hidden rounded-2xl border border-brand-900/8 bg-white p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
          >
            <span className="absolute -right-2 -top-4 text-7xl font-extrabold text-brand-900/5">{s.step}</span>
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-800 text-amber-300">
              {s.icon}
            </span>
            <h3 className="mt-4 text-lg font-bold text-brand-950">{s.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
