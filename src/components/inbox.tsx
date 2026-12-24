"use client";

import Link from "./app-link";
import { startTransition, useEffect, useState } from "react";
import { updateMessages } from "@/app/actions/workspace";
import { Submit } from "./forms";

type Row = { id: string; from: string; text: string; status: "new" | "read" | "spam"; held: boolean; when: string; iso: string; href: string };

/** Marks a message as read once it is on screen. Doing it on the server would also count link previews. */
export function MarkRead({ id }: { id: string }) {
  useEffect(() => {
    const data = new FormData();
    data.set("id", id);
    data.set("action", "read");
    startTransition(() => updateMessages(data));
  }, [id]);
  return null;
}

export function MessageList({ rows, openId, folder }: { rows: Row[]; openId?: string; folder: string }) {
  const [picked, setPicked] = useState<string[]>([]);
  const visible = picked.filter((id) => rows.some((row) => row.id === id));
  const open = rows.filter((row) => !row.held);
  return (
    <form action={async (data) => { await updateMessages(data); setPicked([]); }}>
      <div className="flex min-h-14 flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <label className="mr-2 flex items-center gap-2.5 py-1">
          <input
            type="checkbox" className="size-5 accent-[#14213a]" checked={open.length > 0 && visible.length === open.length}
            onChange={(event) => setPicked(event.target.checked ? open.map((row) => row.id) : [])}
          />
          <span>{visible.length ? `${visible.length} selected` : "Select all"}</span>
        </label>
        {visible.length > 0 && (
          <>
            {folder === "spam"
              ? <Submit name="action" value="read" className="btn btn-plain btn-small">Not spam</Submit>
              : <><Submit name="action" value="read" className="btn btn-plain btn-small">Mark read</Submit>
                  <Submit name="action" value="spam" className="btn btn-plain btn-small">Spam</Submit></>}
            <Submit name="action" value="delete" className="btn btn-bad btn-small">Delete</Submit>
          </>
        )}
      </div>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={row.id} className={`relative flex gap-3 px-4 py-3 ${row.id === openId ? "bg-[#e6eef8]" : "hover:bg-white"}`}>
            <input
              type="checkbox" name="id" value={row.id} aria-label={`Select the message from ${row.from}`} disabled={row.held}
              className="relative z-10 mt-0.5 size-5 shrink-0 accent-[#14213a]" checked={visible.includes(row.id)}
              onChange={(event) => setPicked(event.target.checked ? [...visible, row.id] : visible.filter((id) => id !== row.id))}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <Link
                  href={row.href} scroll={false} prefetch={false} aria-current={row.id === openId ? "true" : undefined}
                  className={`truncate after:absolute after:inset-0 ${row.status === "new" ? "font-bold" : ""}`}
                >
                  {row.from}
                </Link>
                <time dateTime={row.iso} className="num shrink-0 text-sm text-soft">{row.when}</time>
              </div>
              <p className="truncate text-soft">{row.text}</p>
            </div>
            {row.status === "new" && !row.held && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-post"><span className="sr-only">Unread</span></span>}
          </li>
        ))}
      </ul>
    </form>
  );
}
