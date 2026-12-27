import { Network, type Point, type Streets } from "./routing.ts";
export type Place = [number, number, string, string];
export type Pin = { name: string; node: number };
export type Closure = { edge: number; whole: boolean };
export type Plan = { start: Pin; end: Pin; cuts: Closure[] };
export type Trip = NonNullable<ReturnType<Network["route"]>>;
export type Incident = {
  id: string;
  point: Point;
  title: string;
  category: string;
  severity: string;
  detail: string;
  update: string;
  updated: string;
  closed: string[];
};
export function inside([x, y]: Point, [w, s, e, n]: Streets["bounds"]) {
  return x >= w && x <= e && y >= s && y <= n;
}
type Report = {
  id: string;
  status: string;
  location: string;
  point: string;
  geography?: { coordinates: Point };
  category: string;
  severity: string;
  comments: string;
  currentUpdate: string;
  currentUpdateDateTime: string;
  lastModifiedTime: string;
  streets?: { closure: string; name: string; directions: string }[];
};
export function reports(raw: Report[], bounds: Streets["bounds"]): Incident[] {
  if (!Array.isArray(raw)) throw Error("Unexpected TfL response");
  return raw.flatMap((r) => {
    if (!/^Active( Long Term)?$/i.test(r?.status)) return [];
    let point = r.geography?.coordinates;
    if (!point) {
      try {
        point = JSON.parse(r.point);
      } catch {
        return [];
      }
    }
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      !point.every(Number.isFinite) ||
      !inside(point, bounds)
    )
      return [];
    const title = (r.location || r.id)
      .split("(")[0]
      .trim()
      .replace(/\b[A-Z]{2,}\b/g, (w) => w[0] + w.slice(1).toLowerCase());
    const closed = (r.streets || [])
      .filter((s) => s.closure === "Closed")
      .map((s) => [s.name, s.directions].filter(Boolean).join(" · "));
    return [
      {
        id: r.id,
        point,
        title,
        category: r.category,
        severity: r.severity,
        detail: r.comments,
        update: r.currentUpdate,
        updated: r.currentUpdateDateTime || r.lastModifiedTime,
        closed,
      },
    ];
  });
}
export function build(streets: Streets, places: Place[]) {
  const finland = streets.bounds[0] > 20;
  const net = new Network(streets);
  if (finland) {
    const origin = places.find(
        (p) => p[2] === "Helsinki" && p[3] === "station",
      )!,
      airport = places.find(
        (p) => p[2] === "Lentoasema" && p[3] === "station",
      )!;
    places = [
      [origin[0], origin[1], "Helsinki Central Station", "station"],
      [airport[0], airport[1], "Helsinki Airport Station", "station"],
      ...places,
    ];
  }
  const names = new Map<string, number[]>();
  streets.edges.forEach((e, i) => {
    if (!e[2]) return;
    const list = names.get(e[2]);
    if (list) list.push(i);
    else names.set(e[2], [i]);
  });
  const roads: Place[] = [];
  for (const [name, ids] of names) {
    const node =
      streets.nodes[streets.edges[ids[Math.floor(ids.length / 2)]][0]];
    roads.push([...node, name, "street"]);
  }
  const pin = (name: string) => {
    const p = places.find((x) => x[2] === name);
    if (!p) throw Error("Example place missing: " + name);
    return { name, node: net.pin([p[0], p[1]]).node };
  };
  const sample: Plan = finland
    ? {
        start: pin("Helsinki Central Station"),
        end: pin("Helsinki Airport Station"),
        cuts: [],
      }
    : {
        start: pin("London Victoria"),
        end: pin("London Waterloo"),
        cuts: [{ edge: names.get("Westminster Bridge")![0], whole: true }],
      };
  const index = [...places, ...roads].map((p) => ({
    place: p,
    key: normalize(p[2]),
  }));
  const hospitals = places
    .filter((p) => p[3] === "hospital")
    .map((p) => ({ ...pinFor(p), point: [p[0], p[1]] as Point }));
  function pinFor(p: Place) {
    return { name: p[2], node: net.pin([p[0], p[1]]).node };
  }
  function search(q: string, roadsOnly = false) {
    const k = normalize(q);
    if (!k && finland)
      return roadsOnly
        ? roads.filter((r) =>
            ["Kehä I", "Länsiväylä", "Tuusulanväylä"].includes(r[2]),
          )
        : places.slice(0, 2);
    if (!k && roadsOnly)
      return roads.filter((p) =>
        [
          "Westminster Bridge",
          "Waterloo Bridge",
          "Tower Bridge",
          "Lambeth Bridge",
        ].includes(p[2]),
      );
    if (!k)
      return [
        ...[
          "Heathrow Terminal 5",
          "Canary Wharf",
          "Wembley Stadium",
          "Trafalgar Square",
        ].map((n) => places.find((p) => p[2] === n)!),
        places.find((p) => p[2] === "St Thomas' Hospital")!,
        places.find((p) => p[2] === "The Shard")!,
      ].filter(Boolean);
    return index
      .filter(
        (i) => (!roadsOnly || i.place[3] === "street") && i.key.includes(k),
      )
      .sort(
        (a, b) =>
          a.key.indexOf(k) - b.key.indexOf(k) || a.key.length - b.key.length,
      )
      .slice(0, 9)
      .map((i) => i.place);
  }
  // TfL points can mark junctions or a corridor. Never silently substitute the nearest street.
  const byName = new Map<string, number[]>();
  for (const [name, ids] of names) byName.set(normalize(name), ids);
  function matchReport(i: Incident) {
    const candidates = i.closed.length ? i.closed : [i.title];
    let best: { edge: number; meters: number } | undefined;
    for (const title of candidates) {
      const key = normalize(
        title
          .split(" · ")[0]
          .split("(")[0]
          .replace(/\[[^\]]+\]/g, ""),
      );
      for (const edge of byName.get(key) || []) {
        const [a, b] = streets.edges[edge];
        const xy = ([x, y]: Point) => [
          (x - i.point[0]) * 69300,
          (y - i.point[1]) * 111195,
        ];
        const [x, y] = xy(streets.nodes[a]),
          [u, v] = xy(streets.nodes[b]);
        const dx = u - x,
          dy = v - y;
        const t = Math.max(
          0,
          Math.min(1, (-x * dx - y * dy) / (dx * dx + dy * dy || 1)),
        );
        const meters = Math.hypot(x + t * dx, y + t * dy);
        if (meters <= 120 && (!best || meters < best.meters))
          best = { edge, meters };
      }
    }
    return best;
  }
  function roadId(name: string) {
    const ids = names.get(name);
    return ids?.[Math.floor(ids.length / 2)];
  }
  return {
    streets,
    net,
    sample,
    search,
    hospitals,
    pinFor,
    matchReport,
    roadId,
  };
}
function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
}
export type City = ReturnType<typeof build>;
export const road = (c: City, id: number) =>
  c.streets.edges[id][2] ||
  "Unnamed " + c.streets.edges[id][5].replaceAll("_", " ") + " road";
export const section = (c: City, cut: Closure) =>
  c.net.section(cut.edge, cut.whole);
export const blocked = (c: City, cuts: Closure[]) =>
  new Set(cuts.flatMap((cut) => section(c, cut)));
export function analyze(c: City, p: Plan) {
  const banned = blocked(c, p.cuts);
  const before = c.net.route(p.start.node, p.end.node, new Set());
  const after = banned.size
    ? c.net.route(p.start.node, p.end.node, banned)
    : before;
  return { before, after, banned };
}
export const km = (m: number) => (m / 1000).toFixed(2) + " km";
export function duration(s: number) {
  if (!isFinite(s)) return "No route";
  const n = Math.round(s);
  return n >= 60
    ? Math.floor(n / 60) + "m " + String(n % 60).padStart(2, "0") + "s"
    : n + "s";
}
export function center(c: City, cut: Closure): Point {
  const ids = section(c, cut),
    pts = ids.flatMap((i) =>
      c.streets.edges[i].slice(0, 2).map((n) => c.streets.nodes[Number(n)]),
    );
  const x = pts.reduce((s, p) => s + p[0], 0) / pts.length,
    y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.reduce((a, b) =>
    Math.hypot(a[0] - x, a[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? a : b,
  );
}
export function geojson(c: City, p: Plan, option?: Trip) {
  const { before, after: fastest, banned } = analyze(c, p);
  const after = option || fastest;
  const features = [before, after].flatMap((t, i) =>
    !t || t.points.length < 2
      ? []
      : [
          {
            type: "Feature",
            properties: {
              scenario: i ? (option ? "backup" : "with closures") : "baseline",
              meters: t.meters,
              freeFlowSeconds: t.seconds,
            },
            geometry: { type: "LineString", coordinates: t.points },
          },
        ],
  );
  return {
    type: "FeatureCollection",
    attribution:
      "© OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright",
    networkDate: c.streets.date,
    exported: new Date().toISOString(),
    model:
      "Static speed estimates. No traffic, signals or turn restrictions. No automatic road closures.",
    from: p.start.name,
    to: p.end.name,
    features: [
      ...features,
      ...[p.start, p.end].map((pin) => ({
        type: "Feature",
        properties: { name: pin.name },
        geometry: { type: "Point", coordinates: c.streets.nodes[pin.node] },
      })),
      ...[...banned].map((id) => {
        const [a, b] = c.streets.edges[id];
        return {
          type: "Feature",
          properties: { closed: true, name: road(c, id) },
          geometry: {
            type: "LineString",
            coordinates: [c.streets.nodes[a], c.streets.nodes[b]],
          },
        };
      }),
    ],
  };
}
