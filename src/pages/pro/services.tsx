import { useEffect, useMemo, useState } from "react";
import { Check, Search, Wrench } from "lucide-react";
import type { Service } from "../../lib/types";
import { api } from "../../lib/api";
import { formatINR } from "../../lib/utils";
import { Button, Input, Spinner } from "../../components/ui";
import { useToast } from "../../components/Toast";

/* ---------- pro service offerings ---------- */

export default function ProServices({ serviceIds, onSaved }: { serviceIds: number[]; onSaved: () => void }) {
  const { notify } = useToast();
  const [catalog, setCatalog] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(serviceIds));
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    api<Service[]>("/services")
      .then(setCatalog)
      .catch(() => notify("Couldn't load the service catalog.", "info"))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const query = q.trim().toLowerCase();
  const grouped = useMemo(() => {
    const list = catalog.filter(
      (s) => !query || `${s.name} ${s.name_marathi ?? ""} ${s.category_name}`.toLowerCase().includes(query)
    );
    const map = new Map<string, Service[]>();
    for (const s of list) {
      const key = s.category_name || "Other";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return [...map.entries()];
  }, [catalog, query]);

  const toggle = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    if (selected.size === 0) {
      notify("Select at least one service you offer.", "info");
      return;
    }
    setSaving(true);
    try {
      await api("/providers/me/services", { method: "PUT", body: { serviceIds: [...selected] } });
      onSaved();
      notify("Services updated — new bookings will only match these.", "success");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner className="py-20" />;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-brand-950">
            <Wrench className="h-5 w-5 text-brand-700" /> Services you offer
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {selected.size} selected · customers can book you only for these services.
          </p>
        </div>
        <Button onClick={save} loading={saving} disabled={selected.size === 0}>
          <Check className="h-4 w-4" /> Save services
        </Button>
      </div>

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search services…" className="w-full pl-9 sm:max-w-sm" />
      </div>

      {grouped.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-brand-50 p-5 text-sm text-slate-500">
          No services match “{q}”. Try another search.
        </p>
      ) : (
        <div className="mt-5 space-y-6">
          {grouped.map(([category, items]) => (
            <div key={category}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">{category}</h3>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((s) => {
                  const on = selected.has(s.id);
                  return (
                    <button
                      key={s.id}
                      onClick={() => toggle(s.id)}
                      aria-pressed={on}
                      className={`flex items-center gap-3 rounded-2xl border-2 p-3 text-left transition-all ${
                        on
                          ? "border-brand-600 bg-brand-50"
                          : "border-brand-900/10 bg-white hover:border-brand-400"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${
                          on ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white"
                        }`}
                      >
                        {on ? <Check className="h-3.5 w-3.5" /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-brand-950">{s.name}</span>
                        <span className="block text-[11px] text-slate-400">
                          {formatINR(s.price)} / {s.unit} · ~{s.duration_minutes} min
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="mt-6 rounded-xl bg-brand-50 px-3 py-2.5 text-[11px] leading-relaxed text-brand-800">
        Auto-match prefers professionals who offer the booked service and are available on the slot date.
        Existing bookings are never affected when you change your services.
      </p>
    </div>
  );
}
