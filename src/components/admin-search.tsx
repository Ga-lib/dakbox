export function AdminSearch({ search, label }: { search: string; label: string }) {
  return (
    <form className="mb-4 flex max-w-md gap-2">
      <input className="field" type="search" name="q" defaultValue={search} aria-label={label} placeholder={label} />
      <button className="btn btn-plain">Search</button>
    </form>
  );
}

export function readListQuery(query: Record<string, string | string[] | undefined>) {
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const page = Math.min(1000, Math.max(1, Math.trunc(Number(query.page)) || 1));
  return { search, page, href: (n: number) => `?${new URLSearchParams({ ...(search && { q: search }), ...(query.near && { near: "1" }), page: String(n) })}` };
}
