import { useEffect, useRef, useState, useMemo } from "react";
import {
  ArrowLeft,
  ArrowDownUp,
  ArrowRight,
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  LocateFixed,
  MapPin,
  MousePointer2,
  Plus,
  RotateCcw,
  Route,
  Search,
  ScanLine,
  TriangleAlert,
  Undo2,
  X,
  GitFork,
  Landmark,
  TrainFront,
  Hospital,
} from "lucide-react";
import {
  type Plan,
  type City,
  type Trip,
  type Closure,
  type Incident,
  type Pin,
  type Place,
  road,
  section,
  km,
  duration,
  analyze,
  blocked,
} from "./model";
import {
  alongRoute,
  corridor,
  distanceChange,
  streetRuns,
  pinAt,
  postcode,
  lookup,
  withCut,
} from "./journey";
import { type Feed, delta } from "./analysis";
import { nearbyReports } from "./insights";
import type { Point } from "./routing";
import type { View } from "./MapView";
import { areaName, hel, TrafficCheck } from "./Travel";
import { alternatives } from "./alternatives";

export type Mode = "start" | "end" | "close" | null;
type Props = {
  traffic: import("react").ReactNode;
  city: City;
  plan: Plan;
  base: Trip | null;
  trip: Trip | null;
  mode: Mode;
  choose: (m: Mode) => void;
  change: (p: Plan) => void;
  sample: boolean;
  begin: () => void;
  reset: () => void;
  undo: () => void;
  canUndo: boolean;
  feed: Feed & { busy: boolean };
  details: (i: Incident) => void;
  preview?: Closure;
  show: (c?: Closure) => void;
  apply: () => void;
  setPoint: (pin: Pin, slot: "start" | "end") => void;
  fresh?: Partial<Plan>;
  point?: Point;
  clear: () => void;
  focus: (v: View) => void;
  select: (t?: Trip, index?: number) => void;
  option?: Trip;
  scan: () => void;
  info: () => void;
};
function placeIcon(kind: string) {
  const Icon =
    kind === "station"
      ? TrainFront
      : kind === "hospital"
        ? Hospital
        : kind === "landmark"
          ? Landmark
          : kind === "street"
            ? Route
            : MapPin;
  return <Icon />;
}
function SearchPanel({ p }: { p: Props }) {
  const { mode, city, setPoint, trip, show } = p;
  const [query, write] = useState(""),
    [error, warn] = useState(""),
    [busy, working] = useState(false),
    [idx, highlight] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const active = useRef(true);
  useEffect(
    () => () => {
      abort.current?.abort();
      active.current = false;
    },
    [],
  );
  const streets = mode === "close";
  const recommended = useMemo(
    () => (trip ? alongRoute(city, trip) : []),
    [city, trip],
  );
  const code = hel ? null : postcode(query);
  const list = useMemo(() => {
    if (!query && streets && recommended.length)
      return recommended.map((r) => ({
        name: r.name,
        type: "On route",
        edge: r.edge,
        place: undefined as Place | undefined,
      }));
    return city.search(query, streets).map((place) => ({
      name: place[2],
      place,
      type: place[3],
      edge: streets ? city.roadId(place[2]) : undefined,
    }));
  }, [query, streets, city, recommended]);
  function pick(i: number) {
    const row = list[i];
    if (!row) return;
    if (streets && row.edge !== undefined) {
      show({ edge: row.edge, whole: /\bbridge$/i.test(row.name) });
      return;
    }
    if (row.place && mode && mode !== "close")
      setPoint(city.pinFor(row.place), mode);
  }
  async function locate(post: boolean) {
    if (streets || !mode || busy) return;
    const request = new AbortController();
    abort.current = request;
    working(true);
    warn("");
    try {
      const pin = post
        ? await lookup(city, query, request.signal)
        : await new Promise<Pin>((resolve, reject) => {
            if (!navigator.geolocation)
              return reject(Error("Location unavailable. Try a map pin."));
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                try {
                  resolve(
                    pinAt(
                      city,
                      [pos.coords.longitude, pos.coords.latitude],
                      "My location",
                    ),
                  );
                } catch (e) {
                  reject(e);
                }
              },
              () =>
                reject(Error("Location unavailable. Use a place or map pin.")),
              { timeout: 9000 },
            );
          });
      if (active.current && !request.signal.aborted) setPoint(pin, mode);
    } catch (err) {
      if (active.current && !request.signal.aborted)
        warn(
          err instanceof Error
            ? err.message
            : "Lookup failed. Please try a map point.",
        );
    } finally {
      if (active.current) working(false);
    }
  }
  return (
    <div className="finder">
      <div className="row">
        <button className="back" onClick={p.clear}>
          <ArrowLeft />
          Back to trip
        </button>
        <small>{areaName}</small>
      </div>
      <h2>
        {streets
          ? "Test a road closure"
          : mode === "start"
            ? "Where from?"
            : "Where to?"}
      </h2>
      {p.fresh?.start && (
        <p>
          From <b>{p.fresh.start.name}</b>
        </p>
      )}
      <div className="find">
        <Search />
        <input
          autoFocus
          aria-label={streets ? "Find road to close" : "Search " + mode}
          placeholder={
            streets
              ? "Search for a road or bridge"
              : hel
                ? "Place, station or street"
                : "Place, street or full postcode"
          }
          value={query}
          onChange={(e) => {
            write(e.target.value);
            warn("");
            highlight(0);
            abort.current?.abort();
            working(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (code && !streets) locate(true);
              else pick(idx);
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const n =
                (idx + (e.key === "ArrowDown" ? 1 : -1) + list.length) %
                Math.max(1, list.length);
              highlight(n);
              document
                .getElementById("result-" + n)
                ?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
        {!!query && (
          <button
            className="ic"
            aria-label="Clear search"
            onClick={() => {
              abort.current?.abort();
              working(false);
              write("");
              highlight(0);
              warn("");
            }}
          >
            <X />
          </button>
        )}
      </div>
      <div className="pickHint">
        <MousePointer2 />
        Or click a {streets ? "road" : "point"} on the map.
      </div>
      {!streets && !query && (
        <button
          className="useLocation"
          onClick={() => locate(false)}
          disabled={busy}
        >
          <LocateFixed />
          {busy ? "Locating…" : "Use my location"}
        </button>
      )}
      {!streets && code && (
        <>
          <button
            className="useLocation"
            onClick={() => locate(true)}
            disabled={busy}
          >
            <Search />
            {busy ? "Finding…" : "Look up " + code}
          </button>
          <small>Only this postcode goes to Postcodes.io.</small>
        </>
      )}
      {error && (
        <p className="problem" role="status">
          {error}
        </p>
      )}
      {(!code || streets) && (
        <>
          <div className="minorTitle">
            {!query
              ? streets && recommended.length
                ? "Streets on this route"
                : "Suggested places"
              : "Matches"}
          </div>
          <div className="results">
            {list.map(({ type, name }, i) => (
              <button
                key={i}
                className={i === idx ? "highlight" : ""}
                id={"result-" + i}
                onClick={() => pick(i)}
                aria-label={name}
              >
                {placeIcon(streets ? "street" : type)}
                <span>{name}</span>
                <small>{type}</small>
              </button>
            ))}
            {!list.length && (
              <p>No local match. Try a shorter name or a point on the map.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Preview({ p }: { p: Props }) {
  const { city, plan, preview, trip } = p,
    cut = preview!;
  const next = useMemo(
    () => analyze(city, withCut(plan, cut)).after,
    [plan, cut, city],
  );
  const editing = plan.cuts.some((c) => c.edge === cut.edge);
  const blockedNow = blocked(city, plan.cuts);
  const duplicate =
    !editing && section(city, cut).every((e) => blockedNow.has(e));
  return (
    <div className="previewPanel">
      <button className="back" onClick={p.clear}>
        <ArrowLeft />
        Back to trip
      </button>
      <h2>{editing ? "Edit closure" : "What if this closes?"}</h2>
      <div className="cutHeading">
        <Ban />
        {road(city, cut.edge)}
      </div>
      <p>
        Amber shows the part you’re testing. It blocks all mapped directions on
        those segments.
      </p>
      {city.streets.edges[cut.edge][2] && (
        <div className="choice">
          {[false, true].map((whole, i) => (
            <button
              key={i}
              aria-pressed={whole === cut.whole}
              onClick={() => p.show({ ...cut, whole })}
            >
              {whole ? "Named stretch" : "One section"}
            </button>
          ))}
        </div>
      )}
      <div className="previewResult">
        <small>{next ? "Estimated drive" : "No route"}</small>
        {next ? (
          <>
            <h3>
              {duration(next.seconds)} · {km(next.meters)}
            </h3>
            {trip && (
              <p>
                <b>{delta(next.seconds - trip.seconds)}</b> vs the fastest route
                · {distanceChange(next.meters - trip.meters)}
              </p>
            )}
            <div>Via {corridor(city, next, trip)}</div>
          </>
        ) : (
          <p>
            This may block access to a pin or force a route outside the study
            area. Try one section or move a pin.
          </p>
        )}
      </div>
      <button className="primary" disabled={duplicate} onClick={p.apply}>
        {duplicate
          ? "Already closed"
          : editing
            ? "Update closure"
            : "Apply closure"}
        <ArrowRight />
      </button>
      <button className="cancel" onClick={p.clear}>
        Cancel
      </button>
    </div>
  );
}

function Options({ p }: { p: Props }) {
  const { city, plan, trip, option, feed } = p;
  const [choices, put] = useState<ReturnType<typeof alternatives>>();
  useEffect(() => {
    if (!trip) return;
    const timer = setTimeout(() => put(alternatives(city, plan, trip)), 50);
    return () => clearTimeout(timer);
  }, [city, plan, trip]);
  useEffect(() => {
    if (choices && !option)
      document.querySelector(".verdict")?.scrollIntoView({ block: "start" });
  }, [choices]);
  if (!trip) return null;
  if (!choices) return <p role="status">Checking other routes…</p>;
  if (!choices.length)
    return (
      <p>
        No sufficiently different backup found within the search limits. Try
        another endpoint.
      </p>
    );
  return (
    <div className="options">
      <p>Choose a route to see it on the map. Each avoids the same closures.</p>
      {[{ trip, via: corridor(city, trip), overlap: 1 }, ...choices].map(
        (r, i) => {
          const selected =
            i === 0 ? !option : r.trip.edges.join() === option?.edges.join();
          const reports =
            feed.checked && !feed.error
              ? nearbyReports(feed.items, r.trip).length
              : null;
          return (
            <button
              key={i}
              aria-pressed={selected}
              onClick={() => p.select(i === 0 ? undefined : r.trip, i)}
            >
              <div className="row">
                <b>
                  {i === 0 ? "Fastest" : delta(r.trip.seconds - trip.seconds)} ·{" "}
                  {km(r.trip.meters)}
                </b>
                <span>{duration(r.trip.seconds)}</span>
              </div>
              <div className="row">
                <span>Via {i ? corridor(city, r.trip, trip) : r.via}</span>
                {selected && <Check />}
              </div>
              <small>
                {i
                  ? Math.round((1 - r.overlap) * 100) +
                    "% of the fastest path avoided · "
                  : ""}
                {hel
                  ? "Estimated drive"
                  : reports === null
                    ? "TfL unavailable"
                    : reports +
                      (reports === 1 ? " report nearby" : " reports nearby")}
              </small>
            </button>
          );
        },
      )}
      <small>Options are sampled detours. Times exclude live traffic.</small>
    </div>
  );
}

export default function Planner(p: Props) {
  const { plan, city, base, trip, mode, preview, point, sample, feed, option } =
    p;
  const [options, expand] = useState(false);

  const displayed = option || trip;
  const near = useMemo(
    () =>
      displayed && feed.checked && !feed.error
        ? nearbyReports(feed.items, displayed)
        : null,
    [feed.items, feed.checked, feed.error, displayed],
  );
  const via = displayed ? corridor(city, displayed, option ? trip : base) : "";
  const n = point ? city.net.nearest(point) : null;
  const time =
    base && displayed ? Math.round(displayed.seconds - base.seconds) : 0;
  const extra = base && displayed ? displayed.meters - base.meters : 0;
  if (mode) return <SearchPanel p={p} key={mode} />;
  if (preview) return <Preview p={p} />;
  if (point && n)
    return (
      <div className="pinMenu">
        <button className="back" onClick={p.clear}>
          <ArrowLeft />
          Back to trip
        </button>
        <h2>{road(city, n.edge)}</h2>
        <p>Nearest mapped road · {Math.round(n.meters)} m from your pin</p>
        {(["start", "end"] as const).map((slot, i) => (
          <button className="entry" key={slot} onClick={() => p.choose(slot)}>
            <MapPin />
            {i ? "Set as destination" : "Start here"}
            <ArrowRight />
          </button>
        ))}
        <button
          className="entry"
          onClick={() => p.choose("close")}
          disabled={n.meters > 100}
        >
          <Ban />
          Test a closure here
          <ArrowRight />
        </button>
      </div>
    );
  return (
    <div className="planner">
      <div className="row plannerTitle">
        <h2>{sample ? "Example trip" : "Your trip"}</h2>
        <button className="newTrip" onClick={p.begin}>
          <Plus />
          New trip
        </button>
      </div>
      <div className="stops">
        {(["start", "end"] as const).map((slot, i) => (
          <button
            key={slot}
            className={"stop " + slot}
            aria-label={"Change " + slot}
            onClick={() => p.choose(slot)}
          >
            <i>{i ? "B" : "A"}</i>
            <span>
              <small>{i ? "To" : "From"}</small>
              <b>{plan[slot].name}</b>
            </span>
          </button>
        ))}
        <button
          className="swap"
          onClick={() =>
            p.change({ ...plan, start: plan.end, end: plan.start })
          }
          title="Swap endpoints"
          aria-label="Swap"
        >
          <ArrowDownUp />
        </button>
      </div>
      <div className="row sectionHeading">
        <h3>{plan.cuts.length ? "Test closures" : "No test closures"}</h3>
        <button className="text" onClick={() => p.choose("close")}>
          <Plus />
          Add closure
        </button>
      </div>
      <div className="cuts">
        {plan.cuts.map((c, i) => (
          <div className="cutrow" key={i}>
            <Ban />
            <button onClick={() => p.show(c)}>{road(city, c.edge)}</button>
            <button
              className="ic"
              aria-label={"Reopen " + road(city, c.edge)}
              title="Reopen this road"
              onClick={() =>
                p.change({ ...plan, cuts: plan.cuts.filter((x) => x !== c) })
              }
            >
              <X />
            </button>
          </div>
        ))}
      </div>
      {(plan.cuts.length > 0 || p.canUndo) && (
        <div className="row editRow">
          {!!plan.cuts.length && <small>Simulated only</small>}
          <div>
            {p.canUndo && (
              <button className="text" onClick={p.undo}>
                <Undo2 />
                Undo
              </button>
            )}
            {!!plan.cuts.length && (
              <button
                className="text"
                onClick={() => p.change({ ...plan, cuts: [] })}
              >
                Clear all
              </button>
            )}
          </div>
        </div>
      )}
      {displayed && base ? (
        <>
          <section className="verdict" aria-live="polite">
            <div className="row">
              <small>
                {option
                  ? "Backup route"
                  : plan.cuts.length
                    ? "With closures"
                    : "Fastest route"}
              </small>
              <span>Estimate · {km(displayed.meters)}</span>
            </div>
            <div className="journeyTime">
              <strong>{duration(displayed.seconds)}</strong>
              {(!!plan.cuts.length || !!option) && <b>{delta(time)}</b>}
            </div>
            <h3>Via {via}</h3>
            {(!!plan.cuts.length || !!option) && (
              <p>
                {!time
                  ? "Same time as with clear roads."
                  : distanceChange(extra) +
                    " vs " +
                    duration(base.seconds) +
                    " with clear roads."}
              </p>
            )}
            <div className="itineraryActions">
              <button
                className="primary"
                onClick={() => {
                  if (options || option) {
                    p.select(undefined);
                    document.querySelector("article")?.scrollTo(0, 0);
                  }
                  expand(!(options || option));
                }}
              >
                <GitFork />
                {option
                  ? "Back to fastest"
                  : options
                    ? "Hide options"
                    : "Compare routes"}
              </button>
              <button
                className="secondary"
                onClick={p.scan}
                title="Test each road on the fastest route"
              >
                <ScanLine />
                Test roads
              </button>
            </div>
          </section>
          {(options || option) && <Options p={p} />}
          {hel ? (
            p.traffic
          ) : (
            <div className="tripReports">
              <div className="row">
                <h3>Near this route</h3>
                <small>Within 250 m</small>
              </div>
              {!near ? (
                <p>
                  {feed.busy
                    ? "Checking TfL…"
                    : "TfL unavailable. Check again in Disruptions."}
                </p>
              ) : !near.length ? (
                <p>No active TfL reports within 250 m.</p>
              ) : (
                near.map(({ incident, meters }) => (
                  <button
                    className="entry"
                    key={incident.id}
                    onClick={() => p.details(incident)}
                  >
                    <TriangleAlert />
                    <div>
                      <b>{incident.title}</b>
                      <small>
                        {incident.category} · {incident.severity} ·{" "}
                        {Math.round(meters)} m away
                      </small>
                    </div>
                    <ChevronRight />
                  </button>
                ))
              )}
            </div>
          )}
          <TrafficCheck plan={plan} city={city} />
          <details className="steps">
            <summary>
              <ChevronDown />
              Explore streets on this route
            </summary>
            {streetRuns(city, displayed).map((r, i) => (
              <button
                key={i}
                title="Show street on map"
                onClick={() => p.focus({ point: r.point, zoom: 16 })}
              >
                <span>{r.name}</span>
                <small>{Math.round(r.metres)} m</small>
              </button>
            ))}
          </details>
        </>
      ) : (
        <p className="problem">
          No route through this area. Reopen a road or move a pin away from a
          closed section.
        </p>
      )}
      <div className="plannerNote">
        <button className="note" onClick={p.info}>
          <CircleHelp />
          Driving estimates exclude live traffic.
        </button>
        <button
          title="Reset to example"
          aria-label="Reset to example"
          onClick={p.reset}
        >
          <RotateCcw />
          Example
        </button>
      </div>
    </div>
  );
}
