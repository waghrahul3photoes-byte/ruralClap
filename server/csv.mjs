// Minimal CSV serialiser shared by the earnings exports (pro + admin).
// Values are escaped per RFC 4180: a field containing a comma, quote or
// newline is wrapped in quotes and internal quotes are doubled. Centralising
// this keeps the two export endpoints from drifting on escaping, headers or
// line endings.
export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = String(v ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map((c) => esc(c.label)).join(",");
  const lines = rows.map((r) =>
    columns.map((c) => esc(c.value ? c.value(r) : r[c.key])).join(",")
  );
  return [header, ...lines].join("\r\n");
}

export const CSV_HEADERS = Object.freeze({
  "Content-Type": "text/csv; charset=utf-8",
});
