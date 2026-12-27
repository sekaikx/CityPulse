import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  sources as base,
  providers as baseProviders,
  loadSource,
  merge,
  day,
} from "./feeds";
import { lands, locate, countryName } from "./atlas";
import {
  buildMatcher,
  publishers,
  passage,
  quote,
  story,
  changes,
  withinWindow,
} from "./context";
import type { Signal, Source } from "./types";
import type { NewsItem, Market, Passage, FeedResult } from "../affairs/types";
export const match = buildMatcher(lands);
export const sources: Source[] = [
  ...base,
  ...publishers,
  "PortWatch",
  "Yahoo Finance",
];
export const providers: Record<Source, string> = {
  ...baseProviders,
  "BBC World": "BBC World · headline feed",
  "The Guardian": "The Guardian · world news",
  "UN News": "United Nations · headline feed",
  PortWatch: "IMF PortWatch · estimated daily vessel transits",
  "Yahoo Finance": "Market snapshots · prices may be delayed",
};
export const local = import.meta.env.MODE !== "static";
const active = local ? sources : base;
type Status = {
  items: Signal[];
  checked: number;
  error: boolean;
  busy: boolean;
  changed: string[];
};
export function useWorld() {
  const [feeds, set] = useState<Record<Source, Status>>(
    () =>
      Object.fromEntries(
        sources.map((s) => [
          s,
          {
            items: [] as Signal[],
            checked: 0,
            error: false,
            busy: local || base.some((b) => b === s),
            changed: [] as string[],
          },
        ]),
      ) as Record<Source, Status>,
  );
  const [now, tick] = useState(Date.now);
  const pending = useRef(new Set<AbortController>());
  const refresh = useCallback((newsOnly = false) => {
    const ctrl = new AbortController();
    pending.current.add(ctrl);
    const t = Date.now();
    tick(t);
    const request = async <T>(url: string, timeout = 20000): Promise<T> => {
      const r = await fetch("/api/affairs/" + url, {
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(timeout)]),
      });
      if (!r.ok) throw Error("Unavailable");
      return r.json();
    };
    const news = local
      ? request<(FeedResult<NewsItem[]> & { source: string })[]>("news")
      : null;
    const tasks = (
      newsOnly ? [...(local ? publishers : []), "USGS" as const] : active
    ).map(async (source: Source) => {
      const update = (patch: Partial<Status>) => {
        if (ctrl.signal.aborted) return;
        set((old) => {
          const before = old[source];
          let changed = before.changed;
          if (patch.items && before.checked) {
            changed = [
              ...new Set([...changed, ...changes(before.items, patch.items)]),
            ].filter((id) => patch.items!.some((r) => r.id === id));
          }
          return { ...old, [source]: { ...before, ...patch, changed } };
        });
      };
      update({ busy: true });
      try {
        let items: Signal[],
          status: { stale: boolean; checked: number } | undefined;
        if (source === "PortWatch") {
          const result = await request<FeedResult<Passage[]>>("trade");
          status = result;
          items = result.data.map(passage);
        } else if (source === "Yahoo Finance") {
          const result = await request<FeedResult<Market[]>>("markets", 68000);
          status = result;
          items = result.data.map(quote);
        } else if (
          source === "The Guardian" ||
          source === "BBC World" ||
          source === "UN News"
        ) {
          const result = (await news)?.find((s) => s.source === source);
          if (!result) throw Error("Missing publisher");
          status = result;
          items = result.data.map((n) => story(n, match, countryName));
        } else {
          items = (
            await loadSource(
              source,
              t,
              AbortSignal.any([ctrl.signal, AbortSignal.timeout(20000)]),
            )
          ).map(locate);
        }
        if (status?.stale && !items.length) throw Error("No data");
        update({
          items,
          checked: status?.checked || Date.now(),
          busy: false,
          error: !!status?.stale,
        });
      } catch {
        update({ error: true, busy: false });
      }
    });
    void Promise.all(tasks).finally(() => pending.current.delete(ctrl));
  }, []);
  useEffect(() => {
    refresh();
    let cycle = 0;
    const poll = setInterval(() => {
      cycle = (cycle + 1) % 5;
      if (!pending.current.size) refresh(!!cycle);
    }, 60000);
    const clock = setInterval(() => tick(Date.now()), 15000);
    return () => {
      pending.current.forEach((c) => c.abort());
      pending.current.clear();
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [refresh]);
  const all = useMemo(
    () =>
      merge(active.flatMap((s) => feeds[s].items)).filter((r) =>
        withinWindow(r, now - 7 * day, now),
      ),
    [feeds, now],
  );
  const changed = useMemo(
    () => new Set(active.flatMap((s) => feeds[s].changed)),
    [feeds],
  );
  return {
    all,
    feeds,
    now,
    changed,
    active,
    refresh: () => refresh(),
    busy: active.some((s) => feeds[s].busy),
    ok: active.filter((s) => feeds[s].checked && !feeds[s].error).length,
    clearChanges: () =>
      set(
        (old) =>
          Object.fromEntries(
            sources.map((s) => [s, { ...old[s], changed: [] as string[] }]),
          ) as Record<Source, Status>,
      ),
  };
}
