import { Clock, Star, Wrench } from "lucide-react";
import { Button } from "../ui";

/* Final call-to-action band for professionals and customers. */
export function ProCta() {
  return (
    <section className="mx-auto max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-400 via-amber-300 to-amber-500 px-8 py-12 shadow-lift">
        <div className="pointer-events-none absolute -right-10 -top-10 h-52 w-52 rounded-full bg-white/25 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-14 left-1/3 h-40 w-40 rounded-full bg-brand-900/10 blur-2xl" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-brand-950/10 px-3 py-1 text-xs font-bold text-brand-950">
              <Star className="h-3.5 w-3.5 fill-brand-950" /> For professionals
            </p>
            <h3 className="mt-3 text-3xl font-extrabold tracking-tight text-brand-950 sm:text-4xl">
              Earn up to ₹45,000/month
              <span className="font-marathi text-2xl font-bold"> · पुण्यनगरीत</span>
            </h3>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-brand-950/80">
              Join Nashik's fastest growing partner network. Free training, work tools, insurance and steady customer
              flow — no shop, no banners, no middlemen.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
            <Button to="/become-pro" size="lg" className="bg-brand-950 text-white hover:bg-brand-900">
              <Wrench className="h-5 w-5" /> Become a Professional
            </Button>
            <Button
              to="/services"
              size="lg"
              variant="outline"
              className="border-brand-950/25 bg-white/50 hover:bg-white"
            >
              <Clock className="h-5 w-5" /> Book a Service
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
