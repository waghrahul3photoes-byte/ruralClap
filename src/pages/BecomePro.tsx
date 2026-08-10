import { useState } from "react";
import { Check, CheckCircle2, GraduationCap, IndianRupee, Search, ShieldCheck, Wallet } from "lucide-react";
import { api } from "../lib/api";
import type { Service } from "../lib/types";
import { useFetch } from "../lib/useFetch";
import { formatINR } from "../lib/utils";
import { Button, Field, Input, Select, Textarea } from "../components/ui";

const PERKS = [
  {
    icon: <IndianRupee className="h-5 w-5" />,
    title: "Earn up to ₹45k/month",
    desc: "Steady customer flow from across Nashik — no shop needed.",
  },
  {
    icon: <GraduationCap className="h-5 w-5" />,
    title: "Free training & tools",
    desc: "Technical training, branded kits and work supplies provided.",
  },
  {
    icon: <ShieldCheck className="h-5 w-5" />,
    title: "Insurance & warranty support",
    desc: "You're insured on every visit; we handle disputes and guarantees.",
  },
  {
    icon: <Wallet className="h-5 w-5" />,
    title: "Weekly payouts",
    desc: "Transparent commission slabs (8.5%–25%) with weekly settlements.",
  },
];

export default function BecomePro() {
  const { data: catalog, loading: catalogLoading } = useFetch<Service[]>("/services");
  const catalogList = catalog ?? [];
  const [selected, setSelected] = useState<number[]>([]);
  const [q, setQ] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", locality: "", experience: "1", bio: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const query = q.trim().toLowerCase();
  const filtered = catalogList.filter(
    (s) => !query || `${s.name} ${s.name_marathi ?? ""} ${s.category_name}`.toLowerCase().includes(query)
  );
  const grouped = (() => {
    const map = new Map<string, Service[]>();
    for (const s of filtered) {
      const key = s.category_name || "Other";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return [...map.entries()];
  })();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selected.length === 0) {
      setError("Select at least one service you offer.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("/providers/apply", {
        method: "POST",
        body: {
          name: form.name,
          phone: form.phone,
          locality: form.locality,
          experienceYears: Number(form.experience) || 1,
          bio: form.bio,
          serviceIds: selected,
        },
      });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <div className="animate-pop rounded-3xl border border-emerald-200 bg-white p-10 shadow-lift">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-9 w-9" />
          </span>
          <h1 className="mt-4 text-2xl font-extrabold text-brand-950">Application received!</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Dhanyavad, {form.name.split(" ")[0]}! Our Nashik partner team will verify your profile and call you within{" "}
            <span className="font-bold text-brand-900">48 hours</span> to schedule your onboarding & training.
          </p>
          <Button to="/" className="mt-6">
            Back to home
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
        {/* Left pitch */}
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-600">For professionals</p>
          <h1 className="text-3xl font-extrabold tracking-tight text-brand-950 sm:text-4xl text-balance">
            Turn your skill into a steady income in Nashik
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600">
            Plumbers, electricians, beauticians, cleaners, AC technicians, carpenters, painters — if you do the work, we
            bring the customers. Join 2,400+ verified partners across the city.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {PERKS.map((p) => (
              <div key={p.title} className="rounded-2xl border border-brand-900/8 bg-white p-4 shadow-soft">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-800 text-amber-300">
                  {p.icon}
                </span>
                <p className="mt-3 text-sm font-bold text-brand-950">{p.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Application form */}
        <form onSubmit={submit} className="h-fit rounded-3xl border border-brand-900/8 bg-white p-6 shadow-lift sm:p-8">
          <h2 className="text-xl font-extrabold text-brand-950">Apply to join</h2>
          <p className="mt-1 text-sm text-slate-500">Takes 2 minutes. Our team handles the rest.</p>

          <div className="mt-6 space-y-5">
            <Field label="Full name">
              <Input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Suresh Patil"
              />
            </Field>
            <Field label="Phone number">
              <Input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="98765 43210"
                inputMode="tel"
              />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Locality (Nashik)">
                <Input
                  required
                  value={form.locality}
                  onChange={(e) => setForm({ ...form, locality: e.target.value })}
                  placeholder="e.g. Ambad"
                />
              </Field>
              <Field label="Experience (years)">
                <Select value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })}>
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "12", "15", "20+"].map((y) => (
                    <option key={y} value={y}>
                      {y} {y === "1" ? "year" : "years"}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Services you offer" hint="Select at least one — customers can book you for these.">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search services…"
                  className="w-full pl-9"
                />
              </div>
              {catalogLoading ? (
                <p className="mt-2 rounded-xl bg-brand-50 p-3 text-xs text-slate-500">Loading services…</p>
              ) : catalogList.length === 0 ? (
                <p className="mt-2 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-700">
                  Couldn't load the service catalog — try refreshing the page. You can also submit and pick services
                  later from your pro panel.
                </p>
              ) : (
                <div className="mt-2 max-h-72 space-y-4 overflow-y-auto rounded-2xl border border-brand-900/10 bg-white p-3">
                  {grouped.length === 0 ? (
                    <p className="text-xs text-slate-500">No services match “{q}”. Try another search.</p>
                  ) : (
                    grouped.map(([category, items]) => (
                      <div key={category}>
                        <h4 className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          {category}
                        </h4>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {items.map((s) => {
                            const active = selected.includes(s.id);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => toggle(s.id)}
                                aria-pressed={active}
                                className={`flex items-center gap-2.5 rounded-xl border-2 p-2.5 text-left transition-all ${
                                  active
                                    ? "border-brand-600 bg-brand-50"
                                    : "border-brand-900/10 bg-white hover:border-brand-400"
                                }`}
                              >
                                <span
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${
                                    active ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white"
                                  }`}
                                >
                                  {active ? <Check className="h-3.5 w-3.5" /> : null}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-xs font-bold text-brand-950">{s.name}</span>
                                  <span className="block text-[10px] text-slate-400">
                                    {formatINR(s.price)} / {s.unit} · ~{s.duration_minutes} min
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
              <p className="mt-1.5 text-[11px] font-semibold text-brand-700">
                {selected.length} selected{selected.length === 0 ? " — pick at least one to submit" : ""}
              </p>
            </Field>
            <Field label="Short bio / about you">
              <Textarea
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                placeholder="e.g. 8 years experience in home wiring, MCB panels and geyser installation…"
              />
            </Field>

            {error ? <p className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p> : null}

            <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!busy && selected.length === 0}>
              Submit application
            </Button>
            <p className="text-center text-[11px] text-slate-400">
              By applying you agree to identity & background verification by ruralClap.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
