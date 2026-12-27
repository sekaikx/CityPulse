import type { City, Closure, Incident, Plan, Trip } from "./model.ts";
import type { Point } from "./routing.ts";

const RAD = Math.PI / 180;
const EARTH = 6371000;

// Local metric projection centered on the incident, suitable for London routes.
function segmentMeters(p: Point, a: Point, b: Point): number {
  const sx = EARTH * RAD * Math.cos(p[1] * RAD),
    sy = EARTH * RAD;
  const ax = (a[0] - p[0]) * sx,
    ay = (a[1] - p[1]) * sy;
  const bx = (b[0] - p[0]) * sx,
    by = (b[1] - p[1]) * sy;
  const dx = bx - ax,
    dy = by - ay;
  const t = Math.max(
    0,
    Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Distance to the closest part of the route, including segment interiors. */
export function nearbyReports(
  items: Incident[],
  trip: Trip,
  radius = 250,
): { incident: Incident; meters: number }[] {
  if (!trip.points.length || radius < 0) return [];
  return items
    .flatMap((incident) => {
      let meters = Infinity;
      if (trip.points.length === 1)
        meters = segmentMeters(incident.point, trip.points[0], trip.points[0]);
      for (let i = 1; i < trip.points.length; i++) {
        meters = Math.min(
          meters,
          segmentMeters(incident.point, trip.points[i - 1], trip.points[i]),
        );
      }
      return meters <= radius ? [{ incident, meters }] : [];
    })
    .sort(
      (a, b) =>
        a.meters - b.meters ||
        a.incident.id.localeCompare(b.incident.id, "en-GB"),
    );
}

function blockedEdges(city: City, cuts: Closure[]): Set<number> {
  return new Set(cuts.flatMap((cut) => city.net.section(cut.edge, cut.whole)));
}

function worsening(before: number, after: number): number {
  return before === after ? 0 : after - before;
}

function descending(a: number, b: number): number {
  return a === b ? 0 : a > b ? -1 : 1;
}

/** Travel times from the plan origin to each hospital, before and after its cuts. */
export function hospitalImpact(
  city: City,
  plan: Plan,
): { name: string; node: number; before: number; after: number }[] {
  const destinations = city.hospitals.map((h) => h.node);
  const before = city.net.access(plan.start.node, destinations, new Set());
  const blocked = blockedEdges(city, plan.cuts);
  const after = blocked.size
    ? city.net.access(plan.start.node, destinations, blocked)
    : before;
  return city.hospitals
    .map((h, i) => ({
      name: h.name,
      node: h.node,
      before: before[i].seconds,
      after: after[i].seconds,
    }))
    .sort(
      (a, b) =>
        descending(
          worsening(a.before, a.after),
          worsening(b.before, b.after),
        ) ||
        a.name.localeCompare(b.name, "en-GB") ||
        a.node - b.node,
    );
}

/** Test up to six additional closures independently against the current plan. */
export function rankClosures(
  city: City,
  plan: Plan,
  cuts: Closure[],
): { cut: Closure; trip: Trip | null; delta: number }[] {
  const blocked = blockedEdges(city, plan.cuts);
  const baseline = city.net.route(plan.start.node, plan.end.node, blocked);
  return cuts
    .slice(0, 6)
    .map((cut) => {
      const withCut = new Set(blocked);
      for (const id of city.net.section(cut.edge, cut.whole)) withCut.add(id);
      const trip = city.net.route(plan.start.node, plan.end.node, withCut);
      return {
        cut,
        trip,
        delta: worsening(
          baseline?.seconds ?? Infinity,
          trip?.seconds ?? Infinity,
        ),
      };
    })
    .sort((a, b) => descending(a.delta, b.delta));
}
