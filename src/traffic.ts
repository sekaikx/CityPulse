import type { Point, Streets } from "./routing.ts";
import type { Trip } from "./model.ts";

export type SpeedReading = {
  id: string;
  name: string;
  point: Point;
  kmh: number;
  direction: string;
  observed: number;
  bearing?: number;
};

const ROOT = "https://tie.digitraffic.fi/api/tms/v1/stations";
const MAX_AGE = 15 * 60 * 1000;
const RAD = Math.PI / 180;
const EARTH = 6371000;

/** Join the public station catalogue to five-minute mean speeds. */
export function parseSpeeds(
  metadata: unknown,
  data: unknown,
  bounds: Streets["bounds"],
  now = Date.now(),
): SpeedReading[] {
  const meta = metadata as {
    features?: Array<{
      id?: number;
      geometry?: { type?: string; coordinates?: number[] };
      properties?: {
        id?: number;
        name?: string;
        bearing?: number | null;
        collectionStatus?: string;
      };
    }>;
  };
  const values = data as {
    stations?: Array<{
      id?: number;
      sensorValues?: Array<{
        name?: string;
        unit?: string;
        value?: number | null;
        measuredTime?: string;
        timeWindowEnd?: string;
      }>;
    }>;
  };
  if (!Array.isArray(meta?.features) || !Array.isArray(values?.stations))
    throw Error("Unexpected Digitraffic response");
  const stations = new Map<
    number,
    { name: string; point: Point; bearing?: number }
  >();
  for (const feature of meta.features) {
    const p = feature.properties,
      coords = feature.geometry?.coordinates;
    if (
      !p ||
      p.collectionStatus !== "GATHERING" ||
      feature.geometry?.type !== "Point" ||
      !coords ||
      coords.length < 2
    )
      continue;
    const [x, y] = coords,
      id = p.id ?? feature.id;
    if (
      !Number.isInteger(id) ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < bounds[0] ||
      y < bounds[1] ||
      x > bounds[2] ||
      y > bounds[3]
    )
      continue;
    const bearing =
      typeof p.bearing === "number" &&
      Number.isFinite(p.bearing) &&
      p.bearing >= 0 &&
      p.bearing <= 360
        ? p.bearing % 360
        : undefined;
    stations.set(id!, { name: p.name || `TMS ${id}`, point: [x, y], bearing });
  }
  const result = new Map<string, SpeedReading>();
  for (const station of values.stations) {
    const info = stations.get(station.id!);
    if (!info || !Array.isArray(station.sensorValues)) continue;
    for (const sensor of station.sensorValues) {
      // Exclude free-flow percentages, lane speeds, minima, 60-minute averages
      // and values whose unit is unspecified. Both rolling and fixed windows exist.
      const match = /^KESKINOPEUS_5MIN_(?:LIUKUVA|KIINTEA)_SUUNTA([12])$/.exec(
        sensor.name || "",
      );
      if (
        !match ||
        sensor.unit !== "km/h" ||
        typeof sensor.value !== "number" ||
        !Number.isFinite(sensor.value) ||
        sensor.value < 2 ||
        sensor.value >= 199
      )
        continue;
      const observed = Date.parse(
        sensor.timeWindowEnd || sensor.measuredTime || "",
      );
      const measured = Date.parse(sensor.measuredTime || "");
      if (
        !Number.isFinite(observed) ||
        !Number.isFinite(measured) ||
        observed > now + 60000 ||
        measured > now + 60000 ||
        now - observed > MAX_AGE ||
        now - measured > MAX_AGE
      )
        continue;
      const dir = Number(match[1]),
        id = `${station.id}:${dir}`;
      const bearing =
        info.bearing === undefined
          ? undefined
          : (info.bearing + (dir === 2 ? 180 : 0)) % 360;
      const reading: SpeedReading = {
        id,
        name: info.name,
        point: info.point,
        kmh: sensor.value,
        direction: `Direction ${dir}`,
        observed,
        ...(bearing === undefined ? {} : { bearing }),
      };
      const previous = result.get(id);
      if (
        !previous ||
        reading.observed > previous.observed ||
        (reading.observed === previous.observed &&
          sensor.name!.includes("LIUKUVA"))
      )
        result.set(id, reading);
    }
  }
  return [...result.values()].sort((a, b) =>
    a.id.localeCompare(b.id, "en-GB", { numeric: true }),
  );
}

export async function fetchSpeeds(
  bounds: Streets["bounds"],
  signal: AbortSignal,
): Promise<SpeedReading[]> {
  const responses = await Promise.all([
    fetch(ROOT, { signal }),
    fetch(`${ROOT}/data`, { signal, cache: "no-cache" }),
  ]);
  if (responses.some((r) => !r.ok))
    throw Error("Digitraffic speed feed unavailable");
  const [metadata, data] = await Promise.all(responses.map((r) => r.json()));
  return parseSpeeds(metadata, data, bounds);
}

function proximity(
  p: Point,
  a: Point,
  b: Point,
): { meters: number; bearing: number } | null {
  const sx = EARTH * RAD * Math.cos(p[1] * RAD),
    sy = EARTH * RAD;
  const ax = (a[0] - p[0]) * sx,
    ay = (a[1] - p[1]) * sy;
  const dx = (b[0] - a[0]) * sx,
    dy = (b[1] - a[1]) * sy;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1) return null;
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return {
    meters: Math.hypot(ax + t * dx, ay + t * dy),
    bearing: (Math.atan2(dx, dy) / RAD + 360) % 360,
  };
}

/** Nearby, directionally compatible stations for inspection. This does not
 * establish road identity or supply a travel-time estimate. */
export function routeSpeeds(
  trip: Trip,
  readings: SpeedReading[],
): Array<{ reading: SpeedReading; meters: number; edge?: number }> {
  return readings
    .flatMap((reading) => {
      if (reading.bearing === undefined || !Number.isFinite(reading.bearing))
        return [];
      let meters = Infinity,
        edge: number | undefined;
      for (let i = 1; i < trip.points.length; i++) {
        const match = proximity(
          reading.point,
          trip.points[i - 1],
          trip.points[i],
        );
        if (!match) continue;
        const difference = Math.abs(
          ((match.bearing - reading.bearing + 540) % 360) - 180,
        );
        if (difference <= 30 && match.meters < meters) {
          meters = match.meters;
          edge = trip.edges[i - 1];
        }
      }
      return meters <= 100 ? [{ reading, meters, edge }] : [];
    })
    .sort(
      (a, b) =>
        a.meters - b.meters ||
        a.reading.id.localeCompare(b.reading.id, "en-GB"),
    );
}
