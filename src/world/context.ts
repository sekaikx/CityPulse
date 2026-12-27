import type { Market, NewsItem, Passage } from "../affairs/types.ts";
import type { Point, Publisher, Signal } from "./types.ts";

export const publishers: Publisher[] = ["BBC World", "The Guardian", "UN News"];
const aliases: Record<string, string> = {
  "United States": "US",
  "United Kingdom": "GB",
  "South Korea": "KR",
  "North Korea": "KP",
  Britain: "GB",
  British: "GB",
  England: "GB",
  London: "GB",
  Ukraine: "UA",
  Ukrainian: "UA",
  Kyiv: "UA",
  Russia: "RU",
  Russian: "RU",
  Moscow: "RU",
  Gaza: "PS",
  "West Bank": "PS",
  Palestinian: "PS",
  Palestinians: "PS",
  Israel: "IL",
  Israeli: "IL",
  Lebanese: "LB",
  Beirut: "LB",
  Sudanese: "SD",
  Khartoum: "SD",
  Syrian: "SY",
  Iranian: "IR",
  Tehran: "IR",
  Chinese: "CN",
  Beijing: "CN",
  Taiwanese: "TW",
  Japanese: "JP",
  Tokyo: "JP",
  French: "FR",
  Paris: "FR",
  German: "DE",
  Berlin: "DE",
  Venezuelan: "VE",
  Nigerian: "NG",
  Indian: "IN",
  Pakistani: "PK",
  Afghan: "AF",
  Bangladeshi: "BD",
  Yemeni: "YE",
  Turkish: "TR",
  Türkiye: "TR",
  Burma: "MM",
  "DR Congo": "CD",
  DRC: "CD",
  "Democratic Republic of the Congo": "CD",
  "United Arab Emirates": "AE",
  "Suez Canal": "EG",
  "Panama Canal": "PA",
  "Strait of Hormuz": "IR",
  US: "US",
  UK: "GB",
  USA: "US",
  UAE: "AE",
};
// Match the longest phrase first so South Sudan never creates a second Sudan match.
export function buildMatcher(lands: { code: string; name: string }[]) {
  const valid = new Set(lands.map((l) => l.code));
  const names = new Map<string, string>();
  for (const [name, code] of [
    ...lands.map((l) => [l.name, l.code]),
    ...Object.entries(aliases),
  ]) {
    if (
      valid.has(code) &&
      !["Georgia", "Jordan", "Turkey", "Chad", "Strait of Hormuz"].includes(
        name,
      )
    )
      names.set(name.toLowerCase(), code);
  }
  const re = new RegExp(
    "(?<![\\p{L}\\p{N}])(" +
      [...names.keys()]
        .sort((a, b) => b.length - a.length)
        .map((s) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&"))
        .join("|") +
      ")(?![\\p{L}\\p{N}])",
    "giu",
  );
  return (title: string) => [
    ...new Set(
      [...title.matchAll(re)].flatMap(([match]) => {
        if (match.length <= 3 && match !== match.toUpperCase()) return [];
        return [names.get(match.toLowerCase())!];
      }),
    ),
  ];
}
export function story(
  n: NewsItem,
  match: (s: string) => string[],
  name: (s: string) => string,
): Signal {
  const countries = match(n.title);
  const location = countries.map(name).join(", ") || "No location identified";
  return {
    id: "story:" + n.url,
    title: n.title,
    source: n.source as Publisher,
    kind: n.conflict ? "Conflict" : "News",
    url: n.url,
    time: n.time,
    country: countries[0],
    countries,
    location,
    topic: n.trade ? "Trade" : "",
    metric: countries.length ? location : "Feed only",
    detail:
      (n.conflict
        ? "Conflict-related headline. The tag is based on keywords and does not verify an incident. "
        : "") +
      (countries.length
        ? "Country mentions inferred from the headline. The marker represents " +
          (countries.length > 1 ? "a mentioned country" : name(countries[0])) +
          " and does not pinpoint an incident."
        : "No clear country match in the headline. Read the original reporting for context."),
  };
}
// Reference points and adjacent countries are approximate. No vessel positions.
const passages: [number, number, string][] = [
  [32.3, 30.4, "EG"],
  [-79.7, 9.1, "PA"],
  [29.1, 41.1, "TR"],
  [43.3, 12.6, "YE DJ ER"],
  [100, 3, "MY ID SG"],
  [56.3, 26.5, "OM IR"],
  [18.5, -34.5, "ZA"],
  [-5.6, 35.9, "ES MA"],
  [1.4, 51, "GB FR"],
  [12.7, 56, "DK SE"],
  [119.5, 24.5, "TW CN"],
  [129, 34, "JP KR"],
  [140.35, 41.5, "JP"],
  [121, 20, "PH TW"],
  [115.75, -8.6, "ID"],
  [125, -8.2, "ID TL"],
  [120.9, 38.5, "CN"],
  [142, -10.5, "AU PG"],
  [105.85, -5.9, "ID"],
  [118, -1, "ID"],
  [-71, -53, "CL"],
  [-85.7, 21.6, "MX CU"],
  [-74, 19.8, "CU HT"],
  [-67.9, 18.4, "DO PR"],
  [117.1, 7.5, "PH MY"],
  [-168.8, 65.8, "US RU"],
  [120.5, 12.4, "PH"],
  [36.6, 45.3, "UA RU"],
];
const pct = (v: number | null) =>
  v === null ? "n/a" : (v > 0 ? "+" : "") + v.toFixed(1) + "%";
export function passage(p: Passage): Signal {
  const ref = passages[Number(p.id.replace(/^chokepoint/, "")) - 1];
  const countries = ref?.[2].split(" ");
  return {
    id: "trade:" + p.id,
    kind: "Trade",
    source: "PortWatch",
    title: p.name,
    location: p.name,
    point: ref ? [ref[0], ref[1]] : undefined,
    country: countries?.[0],
    countries,
    snapshot: true,
    time: Date.parse(p.date + "T00:00:00Z"),
    metric: p.ships + " transits · " + pct(p.change),
    url: "https://portwatch.imf.org/",
    change: p.change,
    history: p.history.map((h) => ({ label: h.date, value: h.ships })),
    detail:
      "Daily vessel transit estimate for " +
      p.date +
      ". " +
      (p.baseline === null
        ? "Insufficient prior observations."
        : "Median of " +
          (p.history.length - 1) +
          " prior observations was " +
          p.baseline +
          ". ") +
      "Published with a lag and subject to revision. Sources include IMF PortWatch, UN Global Platform and Kpler.",
  };
}
export function quote(q: Market): Signal {
  const fx = q.group === "Currencies";
  const benchmarks: Record<string, [Point, string, string]> = {
    "^FTSE": [[-0.12, 51.51], "GB", "London"],
    "^GDAXI": [[8.68, 50.11], "DE", "Frankfurt"],
    "^N225": [[139.77, 35.68], "JP", "Tokyo"],
    "^BVSP": [[-46.64, -23.55], "BR", "São Paulo"],
    "^AXJO": [[151.21, -33.87], "AU", "Sydney"],
  };
  const [venue, code, city] = benchmarks[q.symbol] || [
    [-74.006, 40.71],
    "US",
    "New York",
  ];

  return {
    id: "quote:" + q.symbol,
    kind: "Markets",
    source: "Yahoo Finance",
    time: q.time,
    point: fx ? undefined : venue,
    country: fx ? undefined : code,
    location: fx ? "Global currency market" : city + " · Market reference",
    snapshot: true,
    title: q.name + " · " + q.symbol,
    topic: q.group,
    metric:
      q.price.toLocaleString("en-US", { maximumFractionDigits: 5 }) +
      " " +
      q.currency +
      " · " +
      pct(q.change),
    url: q.url,
    change: q.change,
    history: q.history.map((value, i) => ({
      label: "Session " + (i + 1),
      value,
    })),
    detail:
      q.group +
      ". Change versus the previous daily close. Quotes may be delayed. " +
      (fx
        ? "Currency trading has no single location."
        : city +
          " represents a market reference, independent of company headquarters."),
  };
}
export function withinWindow(s: Signal, start: number, now: number) {
  return s.time <= now && (s.snapshot || s.time >= start);
}
export function changes(previous: Signal[], next: Signal[]) {
  const known = new Map(previous.map((r) => [r.id, r]));
  return next
    .filter((r) => {
      const before = known.get(r.id);
      return (
        !before ||
        r.time > before.time ||
        r.metric !== before.metric ||
        r.title !== before.title
      );
    })
    .map((r) => r.id);
}
