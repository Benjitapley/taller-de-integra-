"use client";
import { useEffect, useState } from "react";

export type OwnedPublication = { id_publicacion: number; titulo: string; tipo: string; id_arriendo?: number | null; estado: string };

export function useOwnedPublications(enabled = true) {
  const [items, setItems] = useState<OwnedPublication[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const rows: OwnedPublication[] = [], seen = new Set<string>();
        let cursor: string | null = null;
        do {
          const query: URLSearchParams = new URLSearchParams({ limite: "20", ...(cursor ? { cursor } : {}) });
          const response = await fetch(`/web-api/mis-publicaciones?${query}`, { cache: "no-store", signal: controller.signal });
          if (!response.ok) throw new Error();
          const page: { items: OwnedPublication[]; siguiente_cursor: string | null } = await response.json();
          if (!Array.isArray(page.items) || !(page.siguiente_cursor === null || typeof page.siguiente_cursor === "string")) throw new Error();
          rows.push(...page.items);
          cursor = page.siguiente_cursor;
          if (cursor && seen.has(cursor)) throw new Error();
          if (cursor) seen.add(cursor);
        } while (cursor);
        if (!controller.signal.aborted) { setItems(rows); setStatus("ready"); }
      } catch { if (!controller.signal.aborted) { setItems([]); setStatus("error"); } }
    })();
    return () => controller.abort();
  }, [enabled, version]);
  return { items, status, retry: () => { setStatus("loading"); setVersion(value => value + 1); } };
}
