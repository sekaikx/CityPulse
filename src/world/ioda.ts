import type { Signal } from "./types.ts";

const API = "https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events";
const DAY = 86400;
type Event = {
  country: string;
  name: string;
  start: number;
  end: number;
  source: string;
};

/** Summarize overlapping country-level detections. Times in API responses are seconds. */
export function iodaSignals(payload: unknown, now: number): Signal[] {
  const body = payload as { type?: string; error?: unknown; data?: unknown };
  if (
    !body ||
    body.error ||
    body.type !== "outages.events" ||
    !Array.isArray(body.data)
  )
    throw Error("Unexpected IODA response");
  const until = Math.floor(now / 1000),
    from = until - 7 * DAY;
  const events: Event[] = [];
  for (const raw of body.data) {
    if (!raw || typeof raw !== "object") continue;
    const match =
      typeof raw.location === "string" &&
      /^country\/([A-Z]{2})$/.exec(raw.location);
    if (
      !match ||
      !Number.isFinite(raw.start) ||
      !Number.isFinite(raw.duration) ||
      raw.duration <= 0
    )
      continue;
    const start = raw.start,
      end = start + raw.duration;
    if (!Number.isFinite(end) || start > until || end <= from) continue;
    const name =
      typeof raw.location_name === "string" && raw.location_name.trim()
        ? raw.location_name.trim()
        : match[1];
    const source =
      typeof raw.datasource === "string" && raw.datasource
        ? raw.datasource
        : "unspecified";
    events.push({
      country: match[1],
      name,
      start,
      end: Math.min(until, end),
      source,
    });
  }
  // Many simultaneous starts on a single instrument can be a measurement artefact.
  const batch = (e: Event) => e.source + "/" + Math.floor(e.start / 300);
  const simultaneous = new Map<string, Set<string>>();
  for (const e of events) {
    const key = batch(e),
      group = simultaneous.get(key) ?? new Set<string>();
    group.add(e.country);
    simultaneous.set(key, group);
  }
  events.sort(
    (a, b) =>
      a.country.localeCompare(b.country) || a.start - b.start || a.end - b.end,
  );
  const groups: Array<{
    country: string;
    name: string;
    start: number;
    end: number;
    sources: Set<string>;
  }> = [];
  for (const e of events) {
    if (simultaneous.get(batch(e))!.size >= 10) continue;
    const prev = groups.at(-1);
    if (prev && prev.country === e.country && e.start <= prev.end) {
      prev.end = Math.max(prev.end, e.end);
      prev.sources.add(e.source);
    } else
      groups.push({
        country: e.country,
        name: e.name,
        start: e.start,
        end: e.end,
        sources: new Set([e.source]),
      });
  }
  return groups
    .map((g) => {
      const minutes = Math.max(
        1,
        Math.round((g.end - Math.max(from, g.start)) / 60),
      );
      const duration =
        minutes >= 60 ? `${(minutes / 60).toFixed(1)} h` : `${minutes} min`;
      const time = g.end * 1000;
      return {
        id: `ioda:${g.country}:${g.start}`,
        source: "IODA" as const,
        kind: "Internet" as const,
        title: "Internet disruption signal",
        location: g.name,
        country: g.country,
        time,
        started: g.start * 1000,
        detail: `IODA detected an anomaly in country-level connectivity measurements. ${g.sources.size} data source${g.sources.size === 1 ? "" : "s"} contributed to this interval. Last observed in this interval at ${new Date(time).toISOString().slice(0, 16).replace("T", " ")} UTC. Detection does not establish a nationwide outage, cause or current service status.`,
        url: `https://ioda.inetintel.cc.gatech.edu/country/${g.country}`,
        metric: `${duration} detected interval`,
      };
    })
    .sort((a, b) => b.time - a.time || a.id.localeCompare(b.id));
}

/** Fetch the last seven days of country-level events, including all result pages. */
export async function outages(
  now: number,
  signal: AbortSignal,
): Promise<Signal[]> {
  if (!Number.isFinite(now)) throw Error("Invalid IODA time window");
  const until = Math.floor(now / 1000),
    from = until - 7 * DAY;
  const all: unknown[] = [];
  const limit = 5000;
  for (let page = 0; page < 10; page++) {
    const query = new URLSearchParams({
      from: String(from),
      until: String(until),
      entityType: "country",
      limit: String(limit),
      page: String(page),
    });
    const response = await fetch(`${API}?${query}`, { signal });
    if (!response.ok) throw Error("IODA feed unavailable");
    const payload = await response.json();
    if (
      payload?.error ||
      payload?.type !== "outages.events" ||
      !Array.isArray(payload?.data)
    )
      throw Error("Unexpected IODA response");
    all.push(...payload.data);
    if (payload.data.length < limit)
      return iodaSignals({ type: "outages.events", data: all }, now);
  }
  throw Error("IODA results exceeded the pagination limit");
}
