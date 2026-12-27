import {
  blocked,
  road,
  section,
  type City,
  type Plan,
  type Trip,
  type Closure,
  type Pin,
  inside,
} from "./model.ts";
import type { Point } from "./routing.ts";
const crossings = new Set([
  "Albert Bridge",
  "Battersea Bridge",
  "Chelsea Bridge",
  "Vauxhall Bridge",
  "Lambeth Bridge",
  "Westminster Bridge",
  "Waterloo Bridge",
  "Blackfriars Bridge",
  "Southwark Bridge",
  "London Bridge",
  "Tower Bridge",
]);
export function streetRuns(city: City, trip: Trip) {
  const list: { name: string; edge: number; metres: number; point: Point }[] =
    [];
  for (const [i, id] of trip.edges.entries()) {
    const name = road(city, id);
    const a = trip.points[i],
      b = trip.points[i + 1];
    const metres = Math.hypot(
      (b[0] - a[0]) * 111195 * Math.cos((a[1] * Math.PI) / 180),
      (b[1] - a[1]) * 111195,
    );
    const prev = list.at(-1);
    if (prev && prev.name === name) prev.metres += metres;
    else list.push({ name, edge: id, metres, point: a });
  }
  return list;
}
export function corridor(city: City, trip: Trip, against?: Trip | null) {
  const list = streetRuns(city, trip).filter(
    (r) => city.streets.edges[r.edge][2],
  );
  const existing = new Set(against?.edges.map((e) => road(city, e)));
  const fresh = list.filter((x) => !existing.has(x.name));
  const options = fresh.length ? fresh : list;
  return (
    (
      options.find((x) => crossings.has(x.name)) ??
      options.sort((a, b) => b.metres - a.metres)[0]
    )?.name ?? "Local streets"
  );
}
export function distanceChange(d: number) {
  return Math.abs(d) < 0.5
    ? "Same distance"
    : (d > 0 ? "+" : "−") +
        (Math.abs(d) >= 1000
          ? (Math.abs(d) / 1000).toFixed(2) + " km"
          : Math.round(Math.abs(d)) + " m");
}
export function minutes(s: number) {
  return !Number.isFinite(s)
    ? "No route"
    : s < 60
      ? Math.round(s) + " sec"
      : Math.round(s / 60) + " min";
}
export function withCut(plan: Plan, cut: Closure) {
  const existing = plan.cuts.find((c) => c.edge === cut.edge);
  return {
    ...plan,
    cuts: existing
      ? plan.cuts.map((c) => (c === existing ? cut : c))
      : [...plan.cuts, cut],
  };
}
export function alongRoute(city: City, trip: Trip) {
  const list = streetRuns(city, trip);
  const unique = new Map<string, (typeof list)[number]>();
  for (const item of list) {
    if (!city.streets.edges[item.edge][2]) continue;
    const prev = unique.get(item.name);
    if (!prev || item.metres > prev.metres) unique.set(item.name, item);
  }
  return [...unique.values()].sort(
    (a, b) =>
      Number(crossings.has(b.name)) - Number(crossings.has(a.name)) ||
      b.metres - a.metres,
  );
}
export type Trial = {
  name: string;
  cut: Closure;
  trip: Trip | null;
  delay: number;
  via: string;
};
export function trial(
  city: City,
  plan: Plan,
  primary: Trip,
  edge: number,
): Trial {
  const cut = { edge, whole: true },
    ban = blocked(city, plan.cuts);
  for (const e of section(city, cut)) ban.add(e);
  const trip = city.net.route(plan.start.node, plan.end.node, ban);
  return {
    name: road(city, edge),
    cut,
    trip,
    delay: trip ? trip.seconds - primary.seconds : Infinity,
    via: trip ? corridor(city, trip, primary) : "",
  };
}
export function groupTrials(rows: Trial[]) {
  const groups = new Map<string, Trial[]>();
  for (const row of [...rows].sort((a, b) => b.delay - a.delay)) {
    const hash = row.trip?.edges.join("/") ?? "unreachable";
    const group = groups.get(hash);
    if (group) group.push(row);
    else groups.set(hash, [row]);
  }
  return [...groups.values()];
}
export function pinAt(city: City, p: Point, name?: string): Pin {
  if (!inside(p, city.streets.bounds))
    throw Error(
      "Outside the selected area. Choose a point inside the dashed boundary.",
    );
  const n = city.net.pin(p);
  if (n.meters > 250)
    throw Error("No usable road within 250 m. Choose a closer point.");
  return { node: n.node, name: name || road(city, n.edge) };
}
export function postcode(text: string) {
  const s = text.replace(/\s/g, "").toUpperCase();
  return /^[A-Z]{1,2}\d[\dA-Z]?\d[A-Z]{2}$/.test(s) ? s : null;
}
export async function lookup(city: City, text: string, signal: AbortSignal) {
  const code = postcode(text);
  if (!code) throw Error("Enter a full UK postcode.");
  const response = await fetch("https://api.postcodes.io/postcodes/" + code, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
  });
  if (!response.ok)
    throw Error(
      response.status === 404
        ? "Postcode not found. Try a street or a map pin."
        : "Postcode lookup is unavailable. Try a street or a map pin.",
    );
  const { result } = await response.json();
  if (
    !result ||
    !Number.isFinite(result.longitude) ||
    !Number.isFinite(result.latitude)
  )
    throw Error("No coordinates for this postcode.");
  return pinAt(city, [result.longitude, result.latitude], result.postcode);
}
