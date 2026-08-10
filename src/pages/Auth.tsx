import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Clapperboard, KeyRound, Sparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Button, Field, Input } from "../components/ui";
import { BRAND } from "../lib/constants";

export default function Auth() {
  const { user, login, register } = useAuth();
  const [params] = useSearchParams();
  const returnTo = params.get("returnTo") || "/services";
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={returnTo} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register({ name, email, phone: phone || undefined, password });
      }
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-[80vh] items-center justify-center overflow-hidden px-4 py-16">
      <div className="pointer-events-none absolute inset-0 bg-dots opacity-50" />
      <div className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-brand-200/50 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 bottom-10 h-72 w-72 rounded-full bg-amber-200/50 blur-3xl" />

      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-3xl border border-brand-900/10 bg-white shadow-lift lg:grid-cols-2">
        {/* Brand panel */}
        <div className="hidden flex-col justify-between bg-gradient-to-br from-brand-800 to-brand-950 p-10 text-white lg:flex">
          <div>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-amber-400">
              <Clapperboard className="h-6 w-6" />
            </span>
            <h2 className="mt-6 text-2xl font-extrabold leading-tight">Book trusted home services in Nashik</h2>
            <ul className="mt-6 space-y-3 text-sm text-brand-100/90">
              {[
                "Verified & background-checked professionals",
                "Fixed transparent pricing in ₹",
                "30-day warranty on every service",
                "Pay by cash or UPI after the job",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-brand-200/70">{BRAND} · Made with pride in Maharashtra</p>
        </div>

        {/* Form panel */}
        <div className="p-8 sm:p-10">
          <div className="mb-6 flex rounded-xl bg-brand-900/5 p-1">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-bold transition-all ${
                  mode === m ? "bg-white text-brand-900 shadow-soft" : "text-slate-500 hover:text-brand-800"
                }`}
              >
                {m === "login" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-brand-950">
            {mode === "login" ? "Welcome back!" : "Join ruralClap"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "login"
              ? "Sign in to book services and track bookings."
              : "Create an account to book services in under a minute."}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "register" ? (
              <>
                <Field label="Full name">
                  <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Aarav Deshmukh" />
                </Field>
                <Field label="Phone (optional)">
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98765 43210"
                    inputMode="tel"
                  />
                </Field>
              </>
            ) : null}
            <Field label="Email">
              <Input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Password" hint={mode === "register" ? "Minimum 6 characters" : undefined}>
              <Input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </Field>

            {error ? <p className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p> : null}

            <Button type="submit" size="lg" className="w-full" loading={busy}>
              <KeyRound className="h-4 w-4" />
              {mode === "login" ? "Sign in" : "Create account"}
            </Button>
          </form>

          <div className="mt-6 rounded-2xl border border-dashed border-brand-900/15 bg-brand-50/60 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-brand-700">Demo accounts</p>
            <div className="mt-2 space-y-1.5 text-xs text-slate-600">
              <p>
                <span className="font-bold text-brand-900">Customer:</span>{" "}
                <span className="font-mono font-semibold text-brand-900">customer@ruralclap.in</span> · password123
              </p>
              <p>
                <span className="font-bold text-brand-900">Professional:</span>{" "}
                <span className="font-mono font-semibold text-brand-900">pro@ruralclap.in</span> · password123
              </p>
              <p>
                <span className="font-bold text-brand-900">Admin:</span>{" "}
                <span className="font-mono font-semibold text-brand-900">admin@ruralclap.in</span> · password123
              </p>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Customer has sample bookings · pro has a live job queue · admin has the console.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
