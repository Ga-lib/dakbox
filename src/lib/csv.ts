type Row = { id: string; createdAt: Date; status: string; data: Record<string, string> };

/** Spreadsheets run cells that start with these characters as formulas, so they get a leading quote. */
function cell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(rows: Row[]) {
  const fields = [...new Set(rows.flatMap((row) => Object.keys(row.data)))];
  const lines = [["id", "received_at", "status", ...fields].map(cell).join(",")];
  for (const row of rows) {
    lines.push([row.id, row.createdAt.toISOString(), row.status, ...fields.map((f) => row.data[f] ?? "")].map(cell).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
