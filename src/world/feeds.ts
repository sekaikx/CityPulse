import type { Signal, BaseSource as Source, Point, Kind } from "./types.ts";
import { outages } from "./ioda.ts";

// Earthquake adapters and cross-catalogue matching adapted from OSIRIS.
// Natural event adapters ported from Hermes OSINT Map. See THIRD_PARTY.txt.
export const day = 86400000;
export const sources: Source[] = ["USGS", "EMSC", "GDACS", "EONET", "IODA"];
export const providers: Record<Source, string> = {
  USGS: "US Geological Survey · M4.5+",
  EMSC: "European-Mediterranean Seismological Centre · M4.5+",
  EONET: "NASA Earth Observatory · open natural events",
  GDACS: "Global Disaster Alert and Coordination System",
  IODA: "Georgia Tech · country-level internet disruptions",
};
const kinds: Record<string, Kind> = {
  severeStorms: "Storm",
  wildfires: "Fire",
  volcanoes: "Volcano",
  floods: "Flood",
  earthquakes: "Earthquake",
  EQ: "Earthquake",
  TC: "Storm",
  VO: "Volcano",
  FL: "Flood",
  WF: "Fire",
};
const clean = (s: unknown) =>
  typeof s === "string"
    ? s
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 300)
    : "";
export const validPoint = (p: unknown): p is Point =>
  Array.isArray(p) &&
  Number.isFinite(p[0]) &&
  Number.isFinite(p[1]) &&
  Math.abs(p[0]) <= 180 &&
  Math.abs(p[1]) <= 90;
const point = (p: unknown): Point | undefined =>
  validPoint(p) ? [p[0], p[1]] : undefined;
function stamp(v: unknown) {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return NaN;
  return Date.parse(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?$/.test(v) ? v + "Z" : v,
  );
}
export function safeUrl(value: unknown) {
  try {
    const u = new URL(String(value));
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch {
    return "";
  }
}
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
export function endpoint(source: Exclude<Source, "IODA">, now: number) {
  const first = iso(now - 7 * day);
  switch (source) {
    case "USGS":
      return "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson";
    case "EMSC":
      return (
        "https://www.seismicportal.eu/fdsnws/event/1/query?format=json&start=" +
        first +
        "T00:00:00&minmag=4.5&limit=500"
      );
    case "EONET":
      return "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=500";
    case "GDACS":
      return (
        "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?fromDate=" +
        first +
        "&toDate=" +
        iso(now)
      );
  }
}
function centroid(g: any): Point | undefined {
  if (g?.type === "Point") return point(g.coordinates);
  const ring =
    g?.type === "Polygon"
      ? g.coordinates?.[0]
      : g?.type === "MultiPolygon"
        ? g.coordinates?.[0]?.[0]
        : null;
  if (!Array.isArray(ring) || ring.length < 3 || !ring.every(validPoint))
    return;
  let area = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = ring[i],
      [c, d] = ring[(i + 1) % ring.length];
    if (Math.abs(a - c) > 180) return;
    const cross = a * d - c * b;
    area += cross;
    x += (a + c) * cross;
    y += (b + d) * cross;
  }
  return point([x / (3 * area), y / (3 * area)]);
}
function event(
  source: Exclude<Source, "IODA">,
  f: any,
  now: number,
): Signal | undefined {
  if (!f || typeof f !== "object") return;
  if (source === "EONET") {
    if (!Array.isArray(f.geometry) || !clean(f.id) || f.closed) return;
    const sorted = f.geometry
      .filter((g: any) => stamp(g?.date) <= now && centroid(g))
      .sort((a: any, b: any) => stamp(a.date) - stamp(b.date));
    const latest = sorted.at(-1);
    if (!latest) return;
    const category = f.categories?.[0],
      kind = kinds[category?.id] || "Other",
      value = latest.magnitudeValue;
    const metric = Number.isFinite(value)
      ? value + " " + clean(latest.magnitudeUnit)
      : clean(category?.title) || "Open";
    const track: Point[] = sorted.map(centroid);
    return {
      id: "nasa-" + f.id,
      kind,
      source,
      point: track.at(-1),
      track: track.length > 1 ? track : undefined,
      location: "",
      time: stamp(latest.date),
      metric,
      title: clean(f.title) || metric,
      detail: [
        clean(f.description),
        clean(category?.title) +
          " · " +
          sorted.length +
          " observation" +
          (sorted.length === 1 ? "" : "s") +
          ".",
        latest.type === "Point"
          ? "Latest observed position."
          : "Approximate centre of the latest reported area.",
      ]
        .filter(Boolean)
        .join(" "),
      url:
        "https://eonet.gsfc.nasa.gov/api/v3/events/" + encodeURIComponent(f.id),
    };
  }
  const p = f.properties;
  if (!p) return;
  if (source === "GDACS") {
    const id = String(p.eventid),
      type = clean(p.eventtype);
    if (!/^\d+$/.test(id) || !/^[A-Z]{2}$/.test(type)) return;
    const countries: string[] = [
      ...new Set<string>(
        (Array.isArray(p.affectedcountries) ? p.affectedcountries : [])
          .map((c: any) => clean(c?.iso2))
          .filter((c: string) => /^[A-Z]{2}$/.test(c)),
      ),
    ];
    const location = clean(p.country).replace(/,\s*,/g, ",");
    const label = clean(p.alertlevel);
    return {
      id: "gdacs-" + type + id,
      kind: kinds[type] || "Other",
      source,
      point: centroid(f.geometry),
      country: countries[0],
      countries,
      location,
      time: stamp(p.datemodified || p.fromdate),
      title: clean(p.name) || clean(p.description) || type,
      metric: label ? label + " alert" : "Advisory",
      detail: [
        clean(p.severitydata?.severitytext) || clean(p.description),
        label ? "GDACS alert level " + label.toLowerCase() + "." : "",
        "Report updated by GDACS. The marker represents the affected area.",
      ]
        .filter(Boolean)
        .join(" "),
      url:
        "https://www.gdacs.org/report.aspx?eventid=" +
        id +
        "&eventtype=" +
        type,
    };
  }
  const us = source === "USGS",
    mag = p.mag,
    id = clean(us ? f.id : p.unid || f.id);
  const pt = point(f.geometry?.coordinates) || point([p.lon, p.lat]);
  if (
    !id ||
    !pt ||
    !Number.isFinite(mag) ||
    mag < 4.5 ||
    mag > 10 ||
    (us ? p.type && p.type !== "earthquake" : p.evtype && p.evtype !== "ke")
  )
    return;
  const depth = us ? f.geometry?.coordinates?.[2] : p.depth;
  const name = us
    ? clean(p.place)
    : clean(p.flynn_region)
        .toLowerCase()
        .replace(/\b\w/g, (m: string) => m.toUpperCase());
  const location = name || "Offshore";
  return {
    id: source + "-" + id,
    source,
    kind: "Earthquake",
    point: pt,
    title: location,
    location,
    time: stamp(p.time),
    magnitude: mag,
    metric: "M " + mag.toFixed(1),
    detail:
      "Magnitude " +
      mag.toFixed(1) +
      (Number.isFinite(depth)
        ? " at a depth of " + Math.abs(depth).toFixed(1) + " km"
        : "") +
      "." +
      (us && Number.isFinite(p.felt) ? " " + p.felt + " felt reports." : "") +
      (us && p.status === "reviewed" ? " Reviewed by USGS." : ""),
    url: us
      ? "https://earthquake.usgs.gov/earthquakes/eventpage/" +
        encodeURIComponent(id)
      : "https://www.seismicportal.eu/eventdetails.html?unid=" +
        encodeURIComponent(id),
  };
}
export function parseFeed(
  source: Exclude<Source, "IODA">,
  raw: unknown,
  now: number,
) {
  const rows = (raw as any)?.[source === "EONET" ? "events" : "features"];
  if (!Array.isArray(rows)) throw Error("Unsupported feed");
  const reports = new Map<string, Signal>();
  for (const row of rows) {
    const r = event(source, row, now);
    if (
      r &&
      r.point &&
      r.time <= now &&
      r.time >= now - 7 * day &&
      safeUrl(r.url) &&
      (!reports.has(r.id) || reports.get(r.id)!.time < r.time)
    )
      reports.set(r.id, r);
  }
  return [...reports.values()];
}
export async function loadSource(
  source: Source,
  now: number,
  signal: AbortSignal,
) {
  if (source === "IODA") {
    // Show starts inside the window, never turn a clipped historic detection into a fresh report.
    const seen = new Set<string>();
    return (await outages(now, signal))
      .filter(
        (r) =>
          r.started &&
          r.started >= now - 7 * day &&
          r.time - r.started >= 15 * 60000,
      )
      .sort((a, b) => b.started! - a.started!)
      .filter((r) => {
        if (!r.country || seen.has(r.country)) return false;
        seen.add(r.country);
        return true;
      })
      .map((r) => ({ ...r, time: r.started! }));
  }
  const res = await fetch(endpoint(source, now), {
    signal,
    credentials: "omit",
    cache: "no-cache",
  });
  if (!res.ok) throw Error(source + " unavailable");
  return parseFeed(source, await res.json(), now);
}
export function merge(rows: Signal[]) {
  const out = rows.filter((e) => e.source !== "EMSC").map((r) => ({ ...r }));
  for (const r of rows.filter((e) => e.source === "EMSC")) {
    const known = out.find(
      (m) =>
        m.source === "USGS" &&
        !m.links?.length &&
        m.point &&
        r.point &&
        Math.abs(m.point[1] - r.point[1]) < 0.5 &&
        Math.min(
          Math.abs(m.point[0] - r.point[0]),
          360 - Math.abs(m.point[0] - r.point[0]),
        ) < 0.5 &&
        Math.abs(m.time - r.time) < 60000,
    );
    if (known) known.links = [{ source: "EMSC", url: r.url }];
    else out.push(r);
  }
  return out.sort((a, b) => b.time - a.time || a.id.localeCompare(b.id));
}
export function distance(a: Point, b: Point) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((a[1] - b[1]) * r) / 2) ** 2 +
    Math.cos(a[1] * r) *
      Math.cos(b[1] * r) *
      Math.sin(((a[0] - b[0]) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
