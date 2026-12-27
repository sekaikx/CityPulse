import type { IncomingMessage, ServerResponse } from "node:http";
import { XMLParser } from "fast-xml-parser";
import type {
  FeedResult,
  Market,
  NewsItem,
  Passage,
} from "../src/affairs/types.ts";

const rss = [
  ["BBC World", "https://feeds.bbci.co.uk/news/world/rss.xml"],
  ["The Guardian", "https://www.theguardian.com/world/rss"],
  ["UN News", "https://news.un.org/feed/subscribe/en/news/all/rss.xml"],
] as const;
const symbols = [
  ["^GSPC", "S&P 500", "Indices"],
  ["^DJI", "Dow Jones", "Indices"],
  ["^IXIC", "Nasdaq Composite", "Indices"],
  ["^FTSE", "FTSE 100", "Indices"],
  ["^GDAXI", "DAX", "Indices"],
  ["^N225", "Nikkei 225", "Indices"],
  ["^BVSP", "Bovespa", "Indices"],
  ["^AXJO", "ASX 200", "Indices"],
  ["AAPL", "Apple", "Stocks"],
  ["MSFT", "Microsoft", "Stocks"],
  ["NVDA", "NVIDIA", "Stocks"],
  ["TSM", "TSMC", "Stocks"],
  ["CL=F", "WTI crude futures", "Commodities"],
  ["GC=F", "Gold futures", "Commodities"],
  ["EURUSD=X", "EUR / USD", "Currencies"],
] as const;
const conflict =
  /\b(war|wars|conflict|ceasefire|fighting|airstrikes?|invasion|military|troops|violence|armed|peace talks|attacks?|hostages|missiles?)\b/i;
const trade =
  /\b(trade|shipping|ships|cargo|port|suez|panama canal|freight|tariffs?|exports?|imports?|supply chain|oil prices)\b/i;
const parser = new XMLParser({
  ignoreAttributes: false,
  processEntities: true,
  parseTagValue: false,
  trimValues: true,
});
const day = 86400000;
const cache = new Map<
  string,
  { value: FeedResult<unknown>; pending?: Promise<FeedResult<unknown>> }
>();
export function parseNews(xml: string, source: string): NewsItem[] {
  if (xml.length > 4_000_000 || /<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error("Unsupported feed");
  const raw = parser.parse(xml)?.rss?.channel?.item;
  const rows: any[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const seen = new Set<string>();
  return rows
    .flatMap((r) => {
      const title =
        typeof r.title === "string"
          ? r.title
              .replace(/<[^>]*>/g, "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 240)
          : "";
      let url: URL;
      try {
        url = new URL(r.link);
      } catch {
        return [];
      }
      const time = Date.parse(r.pubDate || r["dc:date"] || "");
      if (
        !title ||
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        !Number.isFinite(time) ||
        seen.has(url.href)
      )
        return [];
      seen.add(url.href);
      return [
        {
          id: url.href,
          title,
          url: url.href,
          source,
          time,
          conflict: conflict.test(title),
          trade: trade.test(title),
        },
      ];
    })
    .sort((a, b) => b.time - a.time)
    .slice(0, 35);
}
export function parsePassages(raw: any): Passage[] {
  if (!Array.isArray(raw?.features)) throw Error("PortWatch unavailable");
  const groups = new Map<string, Passage["history"]>();
  const names = new Map<string, string>();
  for (const f of raw.features) {
    const a = f.attributes;
    if (
      !a ||
      typeof a.portid !== "string" ||
      typeof a.portname !== "string" ||
      !/^\d{4}-\d\d-\d\d/.test(a.date) ||
      !Number.isFinite(a.n_total) ||
      a.n_total < 0
    )
      continue;
    const date = a.date.slice(0, 10);
    const history = groups.get(a.portid) || [];
    if (!history.some((h) => h.date === date))
      history.push({ date, ships: a.n_total });
    groups.set(a.portid, history);
    names.set(a.portid, a.portname);
  }
  return [...groups]
    .map(([id, rows]) => {
      const history = rows
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 31);
      const latest = history[0],
        prior = history
          .slice(1)
          .map((h) => h.ships)
          .sort((a, b) => a - b);
      const mid = Math.floor(prior.length / 2);
      const baseline =
        prior.length >= 7
          ? prior.length % 2
            ? prior[mid]
            : (prior[mid - 1] + prior[mid]) / 2
          : null;
      return {
        id,
        name: names.get(id)!,
        date: latest.date,
        ships: latest.ships,
        baseline,
        change: baseline ? ((latest.ships - baseline) / baseline) * 100 : null,
        history: history.reverse(),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function parseMarket(
  raw: any,
  symbol: string,
  name: string,
  group: string,
): Market {
  const r = raw?.chart?.result?.[0],
    m = r?.meta;
  if (
    !m ||
    !Number.isFinite(m.regularMarketPrice) ||
    !Number.isFinite(m.regularMarketTime)
  )
    throw Error("Quote unavailable");
  const history: number[] = (r.indicators?.quote?.[0]?.close || []).filter(
    (n: unknown) => typeof n === "number" && Number.isFinite(n),
  );
  const previous =
    history.length > 1 ? history[history.length - 2] : m.chartPreviousClose;
  return {
    symbol,
    name,
    group,
    price: m.regularMarketPrice,
    currency: m.currency || "",
    time: m.regularMarketTime * 1000,
    change:
      Number.isFinite(previous) && previous !== 0
        ? ((m.regularMarketPrice - previous) / previous) * 100
        : null,
    history,
    url: "https://finance.yahoo.com/quote/" + encodeURIComponent(symbol) + "/",
  };
}
async function get(url: string, kind: "text" | "json") {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: { "User-Agent": "WorldSignal/1.0 public research dashboard" },
  });
  if (!r.ok) throw Error("Upstream HTTP " + r.status);
  return kind === "text" ? await r.text() : await r.json();
}
async function cached<T>(
  key: string,
  ttl: number,
  load: () => Promise<T>,
  empty: T,
): Promise<FeedResult<T>> {
  const entry = cache.get(key);
  if (entry?.pending) return entry.pending as Promise<FeedResult<T>>;
  if (entry && !entry.value.stale && Date.now() - entry.value.checked < ttl)
    return entry.value as FeedResult<T>;
  const task = (async () => {
    try {
      const value: FeedResult<T> = {
        data: await load(),
        checked: Date.now(),
        stale: false,
      };
      cache.set(key, { value });
      return value;
    } catch {
      const value: FeedResult<T> = {
        data: (entry?.value.data as T) ?? empty,
        checked: entry?.value.checked || 0,
        stale: true,
        error: "Source unavailable",
      };
      cache.set(key, { value });
      return value;
    }
  })();
  cache.set(key, {
    value: entry?.value || { data: empty, checked: 0, stale: true },
    pending: task,
  });
  return task;
}
async function news() {
  return Promise.all(
    rss.map(async ([source, url]) => {
      const result = await cached(
        "news:" + source,
        55000,
        async () => {
          const items = parseNews((await get(url, "text")) as string, source);
          if (!items.length) throw Error("Empty publisher feed");
          return items;
        },
        [] as NewsItem[],
      );
      return { source, ...result };
    }),
  );
}
async function tradeData() {
  return cached(
    "trade",
    3600000,
    async () => {
      const date = new Date(Date.now() - 50 * day).toISOString().slice(0, 10);
      const params = new URLSearchParams({
        where: "date >= '" + date + "'",
        outFields: "date,portid,portname,n_total",
        orderByFields: "date DESC",
        resultRecordCount: "2000",
        returnGeometry: "false",
        f: "json",
      });
      const rows = parsePassages(
        await get(
          "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?" +
            params,
          "json",
        ),
      );
      if (!rows.length) throw Error("No transit data");
      return rows;
    },
    [] as Passage[],
  );
}
async function marketData() {
  const results: FeedResult<Market[]>[] = [];
  // Small batches avoid bursts against the quote provider.
  for (let i = 0; i < symbols.length; i += 3) {
    results.push(
      ...(await Promise.all(
        symbols
          .slice(i, i + 3)
          .map(async ([symbol, name, group]) =>
            cached(
              "market:" + symbol,
              900000,
              async () => [
                parseMarket(
                  await get(
                    "https://query1.finance.yahoo.com/v8/finance/chart/" +
                      encodeURIComponent(symbol) +
                      "?range=5d&interval=1d",
                    "json",
                  ),
                  symbol,
                  name,
                  group,
                ),
              ],
              [] as Market[],
            ),
          ),
      )),
    );
  }
  return {
    data: results.flatMap((r) => r.data),
    checked: Math.max(...results.map((r) => r.checked)),
    stale: results.some((r) => r.stale),
    error: results.some((r) => r.stale) ? "Some quotes unavailable" : undefined,
  };
}
export function affairsMiddleware() {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = (req.url || "").split("?")[0];
    if (
      ![
        "/api/affairs/news",
        "/api/affairs/trade",
        "/api/affairs/markets",
      ].includes(path)
    )
      return next();
    if (req.method !== "GET") {
      res.writeHead(405);
      res.end();
      return;
    }
    const task = path.endsWith("/news")
      ? news()
      : path.endsWith("/trade")
        ? tradeData()
        : marketData();
    task
      .then((data) => {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(JSON.stringify(data));
      })
      .catch(() => {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end('{"error":"Source unavailable"}');
      });
  };
}
