import {
  analyze,
  road,
  section,
  type City,
  type Plan,
  type Closure,
  type Pin,
  type Trip,
  type Incident,
  duration,
  km,
} from "./model.ts";
import { hospitalImpact, nearbyReports, rankClosures } from "./insights.ts";
import { parseIntent, type Intent } from "./intent.ts";

export type Feed = { checked: number; error: boolean; items: Incident[] };
const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
function endpoint(city: City, name: string, current: Pin) {
  if (!name.trim() || key(name) === key(current.name)) return current;
  const station = / station$/i.test(name);
  const term = name.trim().replace(/ station$/i, "");
  const hits = city
    .search(term)
    .filter((p) => key(p[2]) === key(term) && (!station || p[3] === "station"));
  // A square or bridge may be mapped as both a landmark and the road on it.
  const landmark = hits.find((p) => p[3] === "landmark"),
    street = hits.find((p) => p[3] === "street");
  if (
    hits.length === 2 &&
    landmark &&
    street &&
    Math.hypot(
      (landmark[0] - street[0]) * 69300,
      (landmark[1] - street[1]) * 111195,
    ) <= 100
  )
    return city.pinFor(landmark);
  if (hits.length !== 1)
    throw Error(
      hits.length
        ? "Several places match “" +
            name +
            "”. Select the exact endpoint in Scenario and ask again using the current trip."
        : "No exact match for “" +
            name +
            "” in central London. Pick the endpoint on the map first.",
    );
  return city.pinFor(hits[0]);
}
function closure(city: City, name: string): Closure {
  const match = city.search(name, true).find((p) => key(p[2]) === key(name));
  const edge = match && city.roadId(match[2]);
  if (edge === undefined)
    throw Error(
      "Could not locate “" +
        name +
        "” in central London. Check its full name or pick it on the map.",
    );
  const cut = { edge, whole: true };
  const selected = new Set(section(city, cut));
  if (city.streets.edges.some((e, i) => e[2] === match![2] && !selected.has(i)))
    throw Error(
      "“" +
        name +
        "” has separate stretches. Select the intended one in Scenario and ask about the current trip.",
    );
  return cut;
}
export function formatTrip(t: Trip | null) {
  return t ? duration(t.seconds) + " · " + km(t.meters) : "No route";
}
export function delta(x: number) {
  return !Number.isFinite(x)
    ? "No route"
    : Math.round(Math.abs(x)) === 0
      ? "No change"
      : (x < 0 ? "−" : "+") + duration(Math.abs(x));
}
const streetNames = (city: City, t: Trip | null) => [
  ...new Set(
    t?.edges.map((i) => city.streets.edges[i][2]).filter(Boolean) ?? [],
  ),
];
export function changes(city: City, before: Trip | null, after: Trip | null) {
  const existing = streetNames(city, before);
  const alternate = streetNames(city, after).filter(
    (n) => !existing.includes(n),
  );
  const bridges = alternate.filter((n) => /\bbridge$/i.test(n));
  return bridges.length ? bridges : alternate.slice(0, 3);
}
export function resolve(city: City, current: Plan, raw: Intent) {
  const i = parseIntent(raw);
  if (i.action === "unsupported")
    throw Error(
      "I can compare central London routes, road closures, hospital access and nearby TfL reports. Try naming a street or bridge. Live speed predictions are unavailable.",
    );
  const start = endpoint(city, i.start, current.start),
    end = endpoint(city, i.end, current.end);
  if (start.node === end.node)
    throw Error("Choose different road points for A and B.");
  const toOpen = new Set(i.reopen.map(key));
  const cuts = current.cuts.filter((c) => !toOpen.has(key(road(city, c.edge))));
  for (const n of toOpen)
    if (!current.cuts.some((c) => key(road(city, c.edge)) === n))
      throw Error(
        "Only roads already closed in this scenario can be reopened.",
      );
  const base = {
    start,
    end,
    cuts: i.base === "clear" && !toOpen.size ? [] : cuts,
  };
  const unique = new Set(i.close.map(key));
  if (unique.size !== i.close.length || [...unique].some((n) => toOpen.has(n)))
    throw Error("Each named road needs one unambiguous action.");
  const candidates = i.close.map((name) => closure(city, name));
  function withCuts(list: Closure[]) {
    const names = list.map((c) => road(city, c.edge));
    return {
      ...base,
      cuts: [
        ...base.cuts.filter((c) => !names.includes(road(city, c.edge))),
        ...list,
      ],
    };
  }
  // Each comparison candidate must first be open, even if the active example already closes it.
  if (i.action === "compare")
    base.cuts = base.cuts.filter((c) => !unique.has(key(road(city, c.edge))));
  const plans =
    i.action === "compare"
      ? rankClosures(city, base, candidates).map((r) => ({
          plan: withCuts([r.cut]),
          name: road(city, r.cut.edge),
          delta: r.delta,
          trip: r.trip,
        }))
      : [];
  const plan = plans[0]?.plan ?? withCuts(candidates);
  return { intent: i, plan, plans, base };
}
export type Result = ReturnType<typeof resolve>;
export function inspect(city: City, p: Plan, feed: Feed, radius: number) {
  const { before, after } = analyze(city, p);
  const sites = hospitalImpact(city, p);
  const affected = sites.filter(
    (h) => Number.isFinite(h.before) && Math.round(h.after - h.before) > 0,
  );
  const lost = affected.filter((h) => !Number.isFinite(h.after));
  const near =
    after && feed.checked && !feed.error
      ? nearbyReports(feed.items, after, radius)
      : null;
  return {
    before,
    after,
    affected,
    lost,
    sites,
    near,
    via: changes(city, before, after),
  };
}
export function samePlan(city: City, a: Plan, b: Plan) {
  if (a.start.node !== b.start.node || a.end.node !== b.end.node) return false;
  const ids = (p: Plan) =>
    [...new Set(p.cuts.flatMap((c) => section(city, c)))]
      .sort((a, b) => a - b)
      .join(",");
  return ids(a) === ids(b);
}
