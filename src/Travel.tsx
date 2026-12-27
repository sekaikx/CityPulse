import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  RefreshCw,
  MapPin,
  ChevronRight,
  Gauge,
} from "lucide-react";
import { duration, km, type City, type Plan, type Trip } from "./model";
import { fetchSpeeds, routeSpeeds, type SpeedReading } from "./traffic";
import type { Point } from "./routing";

const names = {
  central: "Central London",
  london: "London",
  helsinki: "Helsinki",
};
const query = new URLSearchParams(location.search).get("area");
export const area =
  query === "helsinki"
    ? "helsinki"
    : query === "central"
      ? "central"
      : "london";
export const hel = area === "helsinki";
export const areaName = names[area];
export const prefix = area === "central" ? "" : area + "/";
export function Region() {
  return (
    <label className="chooseArea">
      <MapPin size={15} />
      <select
        aria-label="Change area"
        value={area}
        onChange={(e) => {
          location.href = location.pathname + "?area=" + e.target.value;
        }}
      >
        <option value="world">World monitor</option>
        <option value="london">London</option>
        <option value="helsinki">Helsinki</option>
        <option value="central">Central London</option>
      </select>
    </label>
  );
}
export function Guide({
  start,
  scan,
  traffic,
  info,
}: {
  start: () => void;
  scan?: () => void;
  traffic: () => void;
  info: () => void;
}) {
  return (
    <div className="guide">
      <p>
        Plan a drive and find a backup if a road closes. You can start with the
        example on the map.
      </p>
      <button onClick={start}>
        <span>1</span>
        <div>
          <b>Choose a trip</b>
          <small>
            Select New trip and enter two places{hel ? "" : " or UK postcodes"}.
            You can also pick points on the map. Use the city menu to change
            coverage.
          </small>
        </div>
        <ArrowRight />
      </button>
      <button onClick={traffic}>
        <span>2</span>
        <div>
          <b>{hel ? "Check road speeds" : "Check disruptions"}</b>
          <small>
            {hel
              ? "Open Traffic to find five-minute sensor readings near your route. Select one to zoom in."
              : "Open Disruptions to check TfL reports by distance and direction. A nearby report can be on another street."}
          </small>
        </div>
        <ArrowRight />
      </button>
      <button disabled={!scan} onClick={scan}>
        <span>3</span>
        <div>
          <b>Test roads</b>
          <small>
            See which individual closures add the most time. Choose a road to
            preview it in amber. Apply closure changes the trip. Undo takes it
            back.
          </small>
        </div>
        <ArrowRight />
      </button>
      <section>
        <span>4</span>
        <div>
          <b>Compare and share</b>
          <small>
            Select Compare routes to see alternate paths. White shows your
            choice, dashes show the usual drive. Save trip keeps a local copy.
            Share & export creates a link or printable report.
          </small>
        </div>
      </section>
      <p>
        Trip times use mapped speeds.{" "}
        {hel
          ? "Roadside readings describe a single location."
          : "A TomTom check, when enabled, compares a separate live drive between your pins."}{" "}
        Use current navigation guidance when driving.
      </p>
      <button className="guideMore" onClick={info}>
        Sources, privacy and limitations <ChevronRight />
      </button>
    </div>
  );
}
export function useSpeeds(city: City, trip: Trip | null) {
  const [items, set] = useState<SpeedReading[]>([]),
    [busy, wait] = useState(hel),
    [error, fail] = useState(false),
    [now, tick] = useState(Date.now);
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    if (!hel) return;
    request.current?.abort();
    const abort = (request.current = new AbortController());
    wait(true);
    try {
      const readings = await fetchSpeeds(
        city.streets.bounds,
        AbortSignal.any([abort.signal, AbortSignal.timeout(16000)]),
      );
      if (!abort.signal.aborted) {
        set(readings);
        fail(false);
      }
    } catch {
      if (!abort.signal.aborted) {
        fail(true);
        set([]);
      }
    } finally {
      if (!abort.signal.aborted) {
        tick(Date.now());
        wait(false);
      }
    }
  }, [city]);
  useEffect(() => {
    if (!hel) return;
    refresh();
    const t = setInterval(refresh, 180000),
      clock = setInterval(() => tick(Date.now()), 15000);
    const resume = () => {
      if (!document.hidden) {
        tick(Date.now());
        refresh();
      }
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      request.current?.abort();
      clearInterval(t);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh]);
  const fresh = useMemo(
    () => items.filter((r) => now - r.observed <= 900000),
    [items, now],
  );
  const near = useMemo(
    () => (trip ? routeSpeeds(trip, fresh) : []),
    [fresh, trip],
  );
  return { fresh, near, busy, error, refresh, now };
}
type Traffic = ReturnType<typeof useSpeeds>;
export function bearingLabel(r: SpeedReading) {
  return r.bearing === undefined
    ? r.direction
    : ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
        Math.round(r.bearing / 45) % 8
      ];
}
export function speedName(s: string) {
  return s
    .replace(/^.*?Helsinki[_ ,]+/i, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
export function SpeedList({
  data,
  pick,
  selected,
  compact = false,
  all,
  avoid,
}: {
  avoid?: (edge: number) => void;
  data: Traffic;
  pick: (r: SpeedReading) => void;
  selected?: string;
  compact?: boolean;
  all?: () => void;
}) {
  const { busy, near, fresh, now } = data;
  const [q, type] = useState("");
  useEffect(() => {
    if (selected) type("");
  }, [selected]);
  const visits = new Map(near.map((a) => [a.reading.id, a.meters]));
  const rows = compact
    ? near.map((n) => n.reading)
    : [...fresh].sort(
        (a, b) =>
          Number(visits.has(b.id)) - Number(visits.has(a.id)) || a.kmh - b.kmh,
      );
  const shown = rows.filter((r) =>
    speedName(r.name).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const reading = (r: SpeedReading) => {
    const match = near.find((x) => x.reading.id === r.id);
    const edge = match?.edge;
    return (
      <div key={r.id}>
        <button
          data-sensor={r.id}
          className="entry speedRow"
          aria-pressed={selected === r.id}
          onClick={() => pick(r)}
        >
          <strong>
            {Math.round(r.kmh)}
            <small>km/h</small>
          </strong>
          <div>
            <b>
              {speedName(r.name)} · {bearingLabel(r)}
            </b>
            <small>
              {visits.has(r.id)
                ? Math.round(visits.get(r.id)!) + " m from route · "
                : ""}
              {Math.max(0, Math.floor((now - r.observed) / 60000))} min ago
            </small>
          </div>
          <ChevronRight />
        </button>
        {selected === r.id && (
          <div className="sensorDetail">
            <b>
              {new Date(r.observed).toLocaleTimeString("en-GB", {
                timeZone: "Europe/Helsinki",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              Helsinki time · 5 min mean
            </b>
            <p>
              {edge === undefined
                ? "Away from your route or travelling in another direction."
                : "A section of your route runs close to this sensor in a similar direction. It may be a parallel road."}
            </p>
            {edge !== undefined && avoid && (
              <button className="secondary" onClick={() => avoid(edge)}>
                Preview avoiding this section <ArrowRight />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };
  return (
    <section className="speeds">
      <div className="row">
        <h3>{compact ? "Speeds near this route" : "Road speeds"}</h3>
        {compact ? (
          <button className="text" onClick={all}>
            All sensors <ChevronRight />
          </button>
        ) : (
          <button
            className="ic"
            disabled={busy}
            onClick={data.refresh}
            aria-label="Refresh speeds"
          >
            <RefreshCw className={busy ? "spin" : ""} />
          </button>
        )}
      </div>
      {!compact && (
        <>
          <p>
            {fresh.length} directional readings · {near.length} near this route.
            Five-minute means from{" "}
            <a href="https://www.digitraffic.fi/en/road-traffic/lam/">
              Fintraffic
            </a>
            . Nearby sensors appear first, then slower traffic.
          </p>
          <input
            aria-label="Find a sensor"
            value={q}
            placeholder="Filter by road or district"
            onChange={(e) => type(e.target.value)}
          />
        </>
      )}
      {!shown.length ? (
        <p>
          {busy
            ? "Checking sensors…"
            : data.error
              ? "Speed feed unavailable. Try refresh in Traffic."
              : !fresh.length
                ? "No observations in the last 15 minutes."
                : compact
                  ? "No matching sensor within 100 m. Open Traffic to browse the area."
                  : "No sensor matches that search."}
        </p>
      ) : (
        <>
          {(compact ? shown.slice(0, 3) : shown).map(reading)}
          <small>
            Five-minute averages. Direction is approximate. Nearby sensors can
            be on parallel roads.
          </small>
        </>
      )}
    </section>
  );
}
type Drive = {
  seconds: number;
  freeFlow: number;
  meters: number;
  delay: number;
  checked: number;
};
export function TrafficCheck({ plan, city }: { plan: Plan; city: City }) {
  const [enabled, configure] = useState(false),
    [busy, wait] = useState(false),
    [result, set] = useState<Drive>(),
    [error, fail] = useState(false);
  const start = city.streets.nodes[plan.start.node],
    end = city.streets.nodes[plan.end.node];
  const ref = useRef<AbortController | null>(null);
  useEffect(() => {
    if (
      hel ||
      import.meta.env.MODE === "static" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)
    )
      return;
    const ctrl = new AbortController();
    fetch("/api/drive", {
      headers: { "X-WorldSignal": "1" },
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((x) => configure(x.configured === true))
      .catch(() => {});
    return () => {
      ctrl.abort();
      ref.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(
      () => set(undefined),
      Math.max(0, result.checked + 300000 - Date.now()),
    );
    return () => clearTimeout(t);
  }, [result]);
  async function check() {
    wait(true);
    fail(false);
    set(undefined);
    const abort = (ref.current = new AbortController());
    try {
      const reply = await fetch("/api/drive", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-WorldSignal": "1" },
        body: JSON.stringify({ start, end }),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(16000)]),
      });
      if (!reply.ok) throw Error();
      const d: Drive = await reply.json();
      if (
        ![d.seconds, d.freeFlow, d.meters, d.checked, d.delay].every(
          Number.isFinite,
        )
      )
        throw Error();
      set(d);
    } catch {
      if (!abort.signal.aborted) fail(true);
    } finally {
      wait(false);
    }
  }
  const coord = (p: Point) => p[1] + "," + p[0];
  const url =
    "https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=" +
    coord(start) +
    "&destination=" +
    coord(end);
  return (
    <section className="liveDrive">
      {enabled && (
        <>
          <button onClick={check} disabled={busy}>
            <Gauge />
            {busy
              ? "Checking traffic…"
              : result
                ? "Refresh live drive"
                : "Check live drive"}
            <ArrowRight />
          </button>
          {result && (
            <div className="liveTime">
              <b>
                {duration(result.seconds)} · {km(result.meters)}
              </b>
              <p>
                {Math.round((result.meters * 3.6) / result.seconds)} km/h
                average · {duration(result.delay)} above free flow ·{" "}
                {new Date(result.checked).toLocaleTimeString("en-GB", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          )}
          {error && (
            <p role="alert">Live drive unavailable. Try again later.</p>
          )}
          <small>
            Checks your two pins on TomTom’s own route with current traffic.
            Excludes test closures.
          </small>
        </>
      )}
      <a rel="noreferrer" target="_blank" href={url}>
        Open drive in Google Maps <ArrowUpRight />
      </a>
      <small>Shares both pins when opened. Test closures stay here.</small>
    </section>
  );
}
