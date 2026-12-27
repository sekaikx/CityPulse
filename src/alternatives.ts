import type { City, Plan, Trip } from "./model.ts";
import type { Point } from "./routing.ts";

const RAD = Math.PI / 180;
function length(a: Point, b: Point): number {
  const dy = (b[1] - a[1]) * RAD,
    dx = (b[0] - a[0]) * RAD;
  const h =
    Math.sin(dy / 2) ** 2 +
    Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dx / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function key(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}
function isBridge(name: string): boolean {
  return /\bbridge\b(?!\s+(road|street|approach|avenue)\b)/i.test(name);
}

/** Find distinct, feasible detours by avoiding selected portions of the primary route.
 * Returned metrics come from the original speed model. Overlap is the fraction of
 * primary road length shared with each alternative, independent of direction.
 */
export function alternatives(
  city: City,
  plan: Plan,
  primary: Trip,
): { trip: Trip; via: string; overlap: number }[] {
  if (!primary.edges.length || !primary.meters || !primary.seconds) return [];
  const { edges, nodes } = city.streets;
  const banned = new Set(
    plan.cuts.flatMap((c) => city.net.section(c.edge, c.whole)),
  );
  const keys = new Set(
    primary.edges.map((id) => key(edges[id][0], edges[id][1])),
  );
  const primaryNodes = new Set(
    primary.edges.flatMap((id) => [edges[id][0], edges[id][1]]),
  );
  const pairEdges = new Map<string, number[]>();
  // Include reverse-direction OSM edges when excluding a physical segment.
  edges.forEach(([a, b], id) => {
    if (!primaryNodes.has(a) || !primaryNodes.has(b)) return;
    const k = key(a, b);
    if (!keys.has(k)) return;
    const group = pairEdges.get(k);
    if (group) group.push(id);
    else pairEdges.set(k, [id]);
  });
  const segments = primary.edges.map((id) => {
    const [a, b] = edges[id];
    return { id, key: key(a, b), meters: length(nodes[a], nodes[b]) };
  });
  const cuts: number[][] = [];
  // Prefer avoiding a named bridge in full when the route crosses one.
  const bridges = new Set<string>();
  for (const segment of segments) {
    const name = edges[segment.id][2];
    if (isBridge(name) && !bridges.has(name)) {
      bridges.add(name);
      cuts.push(city.net.section(segment.id, true));
    }
  }
  // Avoid short windows at several points along the trip. Windows retain the
  // shared origin and destination and work on unnamed roads as well.
  const total = segments.reduce((sum, s) => sum + s.meters, 0);
  for (const fraction of [0.5, 0.3, 0.7, 0.4, 0.6]) {
    let pos = 0;
    const ids: number[] = [];
    for (const s of segments) {
      const end = pos + s.meters;
      if (
        end >= total * (fraction - 0.045) &&
        pos <= total * (fraction + 0.045)
      )
        ids.push(...(pairEdges.get(s.key) ?? []));
      pos = end;
    }
    if (ids.length) cuts.push(ids);
  }
  const candidates: {
    trip: Trip;
    via: string;
    overlap: number;
    keys: Set<string>;
    cut: number[];
  }[] = [];
  const primaryKeys = new Set(segments.map((s) => s.key));
  const shared = (routeKeys: Set<string>, reference: Set<string>): number => {
    let distance = 0;
    for (const k of routeKeys)
      if (reference.has(k)) {
        const [a, b] = k.split(":").map(Number);
        distance += length(nodes[a], nodes[b]);
      }
    return distance;
  };
  const seen = new Set<string>();
  const trials = cuts.slice(0, 8);
  const initialCount = trials.length;
  for (let trial = 0; trial <= trials.length; trial++) {
    if (trial === initialCount && candidates.length) {
      const first = [...candidates].sort(
        (a, b) => a.trip.seconds - b.trip.seconds,
      )[0];
      const distinct = candidates.some(
        (c) =>
          c !== first &&
          shared(c.keys, first.keys) /
            Math.min(c.trip.meters, first.trip.meters) <=
            0.85,
      );
      if (!distinct) {
        // Keep the first detour's exclusion and also avoid portions of that
        // detour, so a third corridor can be discovered.
        for (const fraction of [0.5, 0.3, 0.7]) {
          const i = Math.min(
            first.trip.edges.length - 1,
            Math.floor(first.trip.edges.length * fraction),
          );
          trials.push([...first.cut, first.trip.edges[i]]);
        }
      }
    }
    if (trial === trials.length) break;
    const cut = trials[trial];
    const blocked = new Set(banned);
    for (const id of cut) {
      blocked.add(id);
      const [a, b] = edges[id];
      for (const reverse of pairEdges.get(key(a, b)) ?? [])
        blocked.add(reverse);
    }
    const trip = city.net.route(plan.start.node, plan.end.node, blocked);
    if (
      !trip ||
      trip.seconds > primary.seconds * 1.8 ||
      trip.meters > primary.meters * 1.8
    )
      continue;
    const signature = trip.edges.join(",");
    if (seen.has(signature)) continue;
    seen.add(signature);
    const routeKeys = new Set(
      trip.edges.map((id) => key(edges[id][0], edges[id][1])),
    );
    const overlap = Math.min(
      1,
      shared(routeKeys, primaryKeys) / primary.meters,
    );
    if (overlap > 0.8) continue;
    const names = new Map<string, number>();
    for (const id of trip.edges) {
      const [a, b, name, , , roadClass] = edges[id];
      if (!name || primaryKeys.has(key(a, b))) continue;
      const major = /^(motorway|trunk|primary|secondary)/.test(roadClass);
      const weight =
        length(nodes[a], nodes[b]) * (isBridge(name) ? 4 : major ? 1.5 : 1);
      names.set(name, (names.get(name) ?? 0) + weight);
    }
    const via =
      [...names].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en-GB"),
      )[0]?.[0] ?? "Alternative streets";
    candidates.push({ trip, via, overlap, keys: routeKeys, cut });
  }
  // Select fast alternatives while avoiding two versions of the same detour.
  candidates.sort((a, b) => {
    const bridgeA = isBridge(a.via),
      bridgeB = isBridge(b.via);
    return (
      Number(bridgeB) - Number(bridgeA) ||
      a.trip.seconds - b.trip.seconds ||
      a.overlap - b.overlap ||
      a.via.localeCompare(b.via, "en-GB")
    );
  });
  const selected: typeof candidates = [];
  for (const candidate of candidates) {
    if (
      selected.some(
        (other) =>
          shared(candidate.keys, other.keys) /
            Math.min(candidate.trip.meters, other.trip.meters) >
          0.85,
      )
    )
      continue;
    selected.push(candidate);
    if (selected.length === 2) break;
  }
  return selected.map(({ trip, via, overlap }) => ({ trip, via, overlap }));
}
