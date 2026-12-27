import {
  geoArea,
  geoCentroid,
  geoContains,
  geoBounds,
  geoEquirectangular,
  geoPath,
} from "d3-geo";
import { feature } from "topojson-client";
import countries from "world-atlas/countries-50m.json";
import { numericToAlpha2 } from "i18n-iso-countries";
import type { Signal, Point } from "./types";
import type { Topology, GeometryCollection } from "topojson-specification";

const world = countries as unknown as Topology<{
  countries: GeometryCollection;
}>;
const project = geoEquirectangular()
  .scale(1000 / Math.PI / 2)
  .translate([500, 250]);
const path = geoPath(project).digits(1);
export const xy = (p: Point): Point => [
  500 + (p[0] * 1000) / 360,
  250 - (p[1] * 1000) / 360,
];
const names = new Intl.DisplayNames(["en"], { type: "region" });
export const countryName = (code?: string) =>
  code && /^[A-Z]{2}$/.test(code) ? names.of(code) || code : "";
export const lands = feature(world, world.objects.countries)
  .features.flatMap((f) => {
    if (
      f.id === "036" &&
      (f.properties as { name: string }).name !== "Australia"
    )
      return [];
    const code =
      numericToAlpha2(f.id || "") ||
      ({ Kosovo: "XK" } as Record<string, string>)[
        (f.properties as { name: string })?.name
      ];
    if (!code || code === "AQ") return [];
    const name = countryName(code);
    const d = path(f);
    const main =
      f.geometry.type === "MultiPolygon"
        ? f.geometry.coordinates
            .map((coordinates) => ({ type: "Polygon" as const, coordinates }))
            .sort((a, b) => geoArea(b) - geoArea(a))[0]
        : f;
    const center = geoCentroid(main);
    return [{ code, name, center, d, bounds: geoBounds(f), f }];
  })
  .sort((a, b) => a.name.localeCompare(b.name));
export const centers = new Map(lands.map((l) => [l.code, l.center]));
const known = new Map<string, string | undefined>();
export function locate(s: Signal) {
  if (s.country || !s.point) return s;
  const key = s.point.join(",");
  if (!known.has(key)) {
    const [x, y] = s.point;
    const land = lands.find(
      ({ bounds: [[w, b], [e, t]], f }) =>
        y >= b &&
        y <= t &&
        (w <= e ? x >= w && x <= e : x >= w || x <= e) &&
        geoContains(f, [x, y]),
    );
    let code = land?.code;
    if (!code) {
      const text = s.title.toLowerCase();
      const named = lands.filter(
        (l) =>
          text.endsWith(", " + l.name.toLowerCase()) ||
          text.endsWith(" of " + l.name.toLowerCase()) ||
          text === l.name.toLowerCase(),
      );
      code = named.sort((a, b) => b.name.length - a.name.length)[0]?.code;
    }
    if (known.size > 3500) known.clear();
    known.set(key, code);
  }
  const country = known.get(key);
  return {
    ...s,
    country,
    location: s.location || countryName(country) || "Offshore",
  };
}
export const position = (r: Signal) =>
  r.point || (r.country ? centers.get(r.country) : undefined);
export function belongs(r: Signal, code: string) {
  return r.country === code || !!r.countries?.includes(code);
}
