import { createRoot } from "react-dom/client";
import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  FolderOpen,
  Hospital,
  Radio,
  RefreshCw,
  Route,
  Search,
  Trash2,
  TriangleAlert,
  X,
  Menu,
  SquareTerminal,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./app.css";
import "./console.css";
import "./trip.css";
import "./travel.css";
import {
  Region,
  Guide,
  SpeedList,
  useSpeeds,
  area,
  areaName,
  prefix,
  hel,
} from "./Travel";
import type { SpeedReading } from "./traffic";
import { alternatives } from "./alternatives";
import Planner, { type Mode } from "./Planner";
import { Scan } from "./Scan";
import { nearbyReports } from "./insights";
import { pinAt, withCut } from "./journey";
import { tripHash, readTrip, reportHTML } from "./share";
import { Share2, FileDown, ArrowLeft, Link2 } from "lucide-react";

import { Command, AnalystPanel, useAnalyst } from "./Analyst";
import MapView, { type View } from "./MapView";
import {
  analyze,
  build,
  center,
  duration,
  geojson,
  inside,
  reports,
  section,
  road,
  type Plan,
  type City,
  type Incident,
  type Closure,
  type Pin,
  type Trip,
} from "./model";
import type { Point } from "./routing";
const root = createRoot(document.getElementById("root")!);
const time = (d: number) =>
  new Date(d).toLocaleTimeString("en-GB", {
    timeZone: hel ? "Europe/Helsinki" : "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const source = "https://api.tfl.gov.uk/Road/all/Disruption";
const fmt = (d: string) =>
  d
    ? new Date(d).toLocaleString("en-GB", {
        timeZone: hel ? "Europe/Helsinki" : "Europe/London",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Unknown";
function Clock() {
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="clock">
      {time(now)} <small>{hel ? "HEL" : "LDN"}</small>
    </span>
  );
}
function useFeed(city: City) {
  const [data, change] = useState<{ items: Incident[]; checked: number }>({
    items: [],
    checked: 0,
  });
  const [busy, working] = useState(true),
    [error, failed] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    controller.current?.abort();
    const abort = (controller.current = new AbortController());
    working(true);
    try {
      const response = await fetch(source, {
        cache: "no-store",
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(14000)]),
      });
      if (!response.ok) throw Error("Unavailable");
      const items = reports(await response.json(), city.streets.bounds);
      change({ items, checked: Date.now() });
      failed(false);
    } catch {
      if (!abort.signal.aborted) failed(true);
    } finally {
      if (!abort.signal.aborted) working(false);
    }
  }, [city]);
  useEffect(() => {
    if (hel) return;
    refresh();
    const t = setInterval(refresh, 300000);
    return () => {
      clearInterval(t);
      controller.current?.abort();
    };
  }, [refresh]);
  return { ...data, busy, error, refresh };
}
type Tab = "Scenario" | "Disruptions" | "Access" | "Saved" | "Analyst" | "Scan";

type Saved = { name: string; backup?: number; plan: Plan; created: string };
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <div className="row">
          <h2>{title}</h2>
          <button className="ic" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function Access({
  city,
  plan,
  banned,
  select,
}: {
  city: City;
  plan: Plan;
  banned: Set<number>;
  select: (pin: Pin) => void;
}) {
  const rows = useMemo(() => {
    const dest = city.hospitals.map((h) => h.node);
    const a = city.net.access(plan.start.node, dest, new Set()),
      b = city.net.access(plan.start.node, dest, banned);
    return city.hospitals
      .map((h, i) => ({ ...h, old: a[i].seconds, now: b[i].seconds }))
      .filter((h) => isFinite(h.old))
      .sort((a, b) => a.old - b.old);
  }, [city, plan.start, banned]);
  const [only, filter] = useState(false);
  const impacted = rows.filter((r) => Math.round(r.now - r.old) > 0);
  return (
    <>
      <h2>Hospital access</h2>
      <p>
        From <b>{plan.start.name}</b> to mapped hospital sites, sorted by
        baseline time. Site locations may differ from entrances.
      </p>
      <div className="impact">
        <strong>
          {impacted.length} / {rows.length}
        </strong>
        <span>slower or cut off</span>
      </div>
      <label className="filter">
        <input type="checkbox" checked={only} onChange={() => filter(!only)} />
        Show affected sites only
      </label>
      <p>
        Modelled driving times only. For planning use, never emergency
        navigation.
      </p>
      {(only ? impacted : rows).map((h) => (
        <button
          key={h.name}
          className="entry"
          onClick={() => select({ node: h.node, name: h.name })}
        >
          <div>
            <b>{h.name}</b>
            <small>
              {duration(h.old)} → {duration(h.now)}{" "}
              {h.now > h.old + 0.5 && isFinite(h.now) && (
                <em>+{duration(h.now - h.old)}</em>
              )}
            </small>
          </div>
          <ArrowUpRight />
        </button>
      ))}
    </>
  );
}
function App({ city }: { city: City }) {
  const { net, streets, sample } = city;
  const initial = useMemo(() => readTrip(city, location.hash), [city]);
  function restore(p: Plan, i?: number) {
    if (!i) return;
    const fastest = analyze(city, p).after;
    const trip = fastest && alternatives(city, p, fastest)[i - 1]?.trip;
    return trip ? { trip, index: i } : undefined;
  }
  const [tab, setTab] = useState<Tab>("Scenario"),
    [plan, update] = useState<Plan>(initial ?? sample),
    [past, historyOfPlans] = useState<{ plan: Plan; backup?: number }[]>([]),
    [firstPin, first] = useState<Partial<Plan>>(),
    [point, mark] = useState<Point>(),
    [choice, select] = useState<{ trip: Trip; index: number } | undefined>(
      () => (initial ? restore(initial, initial.backup) : undefined),
    ),
    [view, focus] = useState<View>({});
  const option = choice?.trip;
  const { before, after, banned } = useMemo(
    () => analyze(city, plan),
    [city, plan],
  );
  const [mode, pick] = useState<Mode>(null),
    [preview, show] = useState<Closure>(),
    [report, openReport] = useState<string>();
  const [popup, modal] = useState<"save" | "info" | "share" | "guide" | null>(
      null,
    ),
    [notice, say] = useState(() =>
      location.hash && !readTrip(city, location.hash)
        ? "This link is invalid or out of date. Showing the example."
        : "",
    ),
    [name, rename] = useState(""),
    [collapsed, collapse] = useState(false);
  const [nearOnly, setNearOnly] = useState(false);
  const [feedSearch, filter] = useState("");
  const panel = useRef<HTMLElement>(null);
  const key = "citypulse.saved." + streets.date;
  const [saved, store] = useState<Saved[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(raw)
        ? raw.filter((s) => {
            try {
              return (
                typeof s?.name === "string" &&
                !!readTrip(city, tripHash(city, s.plan, s.backup))
              );
            } catch {
              return false;
            }
          })
        : [];
    } catch {
      return [];
    }
  });
  const feed = useFeed(city);
  function openAnalysis() {
    say("");
    cancel();
    setTab("Analyst");
    collapse(false);
    openReport(undefined);
    panel.current?.scrollTo(0, 0);
  }
  const analyst = useAnalyst(city, plan, openAnalysis, focus);
  const visible = tab === "Analyst" && analyst.draft ? analyst.draft : plan;
  const pending = useMemo(
    () => (preview ? withCut(plan, preview) : undefined),
    [plan, preview],
  );
  const pendingRoute = useMemo(
    () => (pending ? analyze(city, pending).after : undefined),
    [pending, city],
  );
  const shareLink = useMemo(() => {
    try {
      return location.href.split("#")[0] + tripHash(city, plan, choice?.index);
    } catch {
      return "";
    }
  }, [city, plan, choice]);
  const [copied, copiedLink] = useState(false);
  const [mapMode, compareMap] = useState<"both" | "usual" | "selected">("both");

  const display = useMemo(
    () => (visible === plan ? { before, after } : analyze(city, visible)),
    [visible, plan, before, after],
  );
  const isDraft = visible !== plan && tab === "Analyst" && !!analyst.draft;

  const activeTrip = option ?? after;
  const speeds = useSpeeds(city, activeTrip);
  const [sensor, setSensor] = useState<string>();
  function inspectSpeed(r: SpeedReading) {
    if (tab !== "Disruptions") go("Disruptions");
    setSensor(r.id);
    focus({ point: r.point, zoom: 15 });
    collapse(false);
    requestAnimationFrame(() => {
      const row = document.querySelector('[data-sensor="' + r.id + '"]');
      row?.scrollIntoView({ block: "center" });
    });
  }
  const orderedReports = useMemo(
    () =>
      activeTrip
        ? nearbyReports(feed.items, activeTrip, Infinity)
        : feed.items.map((incident) => ({ incident, meters: Infinity })),
    [activeTrip, feed.items],
  );
  const visibleReports = useMemo(
    () =>
      orderedReports.filter(
        ({ incident: i, meters }) =>
          (!nearOnly || !activeTrip || meters <= 250) &&
          (i.title + " " + i.detail + " " + i.category)
            .toLowerCase()
            .includes(feedSearch.trim().toLowerCase()),
      ),
    [orderedReports, feedSearch, nearOnly, activeTrip],
  );
  const selectedDistance = orderedReports.find(
    (r) => r.incident.id === report,
  )?.meters;
  const selected = feed.items.find((r) => r.id === report),
    match = selected && city.matchReport(selected);
  useEffect(() => {
    if (preview || mode || point) {
      collapse(false);
      panel.current?.scrollTo(0, 0);
    }
  }, [preview, mode, point]);
  useEffect(() => {
    const load = () => {
      const p = readTrip(city, location.hash);
      if (p) {
        change(p, true, p.backup, true);
        go("Scenario");
      } else if (location.hash) say("Trip link is invalid or out of date.");
    };
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, [city, plan, choice]);
  useEffect(() => {
    compareMap("both");
  }, [plan, preview, option, tab, visible]);
  const notify = (m: string) => {
    say(m);
  };
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => say(""), 4200);
      return () => clearTimeout(t);
    }
  }, [notice]);
  function cancel() {
    pick(null);
    mark(undefined);
    first(undefined);
    show(undefined);
  }
  function go(t: Tab) {
    if (t !== "Analyst") {
      analyst.reset();
      analyst.write("");
    }
    cancel();
    setSensor(undefined);
    setTab(t);
    collapse(false);
    openReport(undefined);
    panel.current?.scrollTo(0, 0);
    if (t === "Disruptions" || t === "Access") focus({ overview: true });
    else focus({});
  }
  function change(p: Plan, record = true, backup?: number, fromLink = false) {
    if (p.cuts.length > 64) {
      say("Remove a closure first. Trips support 64 closures.");
      return;
    }
    if (record)
      historyOfPlans((h) => [...h, { plan, backup: choice?.index }].slice(-16));
    if (!fromLink && location.hash)
      history.replaceState(null, "", location.pathname + location.search);
    cancel();
    const restored = restore(p, backup);
    select(restored);
    if (backup && !restored)
      say("That backup is unavailable. Showing the fastest route.");
    panel.current?.scrollTo(0, 0);
    update(p);
    focus({});
  }
  function reset() {
    analyst.write("");
    change(sample);
    go("Scenario");
  }
  function begin() {
    go("Scenario");
    first({});
    pick("start");
    focus({ overview: true });
  }
  function clear() {
    cancel();
    focus({});
  }
  function choose(m: Mode) {
    if (point && m) {
      const q = point;
      cancel();
      if (m === "close") propose(q);
      else {
        try {
          setPoint(pinAt(city, q), m);
        } catch (e) {
          say((e as Error).message);
        }
      }
      return;
    }
    cancel();
    pick(m);
  }
  function setPoint(pin: Pin, slot: "start" | "end") {
    if (firstPin) {
      const next = { ...firstPin, [slot]: pin };
      if (next.start && next.end) {
        if (next.start.node === next.end.node) {
          say("Choose a different destination.");
          return;
        }
        change({ start: next.start, end: next.end, cuts: [] });
        go("Scenario");
      } else {
        first(next);
        pick(slot === "start" ? "end" : "start");
        focus({ point: streets.nodes[pin.node], zoom: 14 });
      }
      return;
    }
    if (plan[slot === "start" ? "end" : "start"].node === pin.node) {
      say("Choose a different point.");
      return;
    }
    change({ ...plan, [slot]: pin, cuts: plan === sample ? [] : plan.cuts });
    go("Scenario");
  }
  function review(c?: Closure) {
    go("Scenario");
    show(c);
    focus({});
  }
  const onHospital = (node: number, name: string) =>
    setPoint({ node, name }, "end");
  function propose(p: Point) {
    const n = net.nearest(p);
    if (n.meters > 100) {
      notify("No mapped road within 100 m. Choose a point closer to a street.");
      return;
    }
    const cut = {
      edge: n.edge,
      whole: /\bbridge$/i.test(streets.edges[n.edge][2]),
    };
    review(cut);
  }
  function mapPick(p: Point) {
    if (!inside(p, streets.bounds)) {
      notify(
        "Outside the study area. Choose a road inside the dashed boundary.",
      );
      return;
    }
    if (!mode) {
      go("Scenario");
      mark(p);
      focus({ point: p, zoom: 15 });
      return;
    }
    if (mode === "close") {
      propose(p);
      return;
    }
    const n = net.pin(p);
    if (n.meters > 250) {
      notify("Choose a point closer to a mapped street.");
      return;
    }
    setPoint({ node: n.node, name: road(city, n.edge) }, mode);
  }
  function see(i: Incident) {
    go("Disruptions");
    openReport(i.id);
    focus({ point: i.point, zoom: 15.5 });
  }
  function persist(items: Saved[]) {
    try {
      localStorage.setItem(key, JSON.stringify(items));
      store(items);
      return true;
    } catch {
      notify("Browser storage unavailable. Export GeoJSON instead.");
      return false;
    }
  }
  function download(html = false) {
    const url = URL.createObjectURL(
      new Blob(
        [
          html
            ? reportHTML(city, plan, feed, option, speeds.near)
            : JSON.stringify(geojson(city, plan, option), null, 2),
        ],
        {
          type: html ? "text/html" : "application/geo+json",
        },
      ),
    );
    const a = document.createElement("a");
    a.download = html
      ? "WorldSignal-trip.html"
      : "worldsignal-" + area + ".geojson";
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !popup) clear();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [popup]);
  const nav = [
    ["Scenario", Route, "Trip planner"],
    ["Disruptions", Radio, hel ? "Traffic" : "Disruptions"],
    [
      hel ? "Access" : "Analyst",
      hel ? Hospital : SquareTerminal,
      hel ? "Hospitals" : "Analysis",
    ],
    ["Saved", FolderOpen, "Saved"],
  ] as const;
  const planning = tab === "Scenario" && !point && !mode && !preview;
  const actions = (
    <>
      <button
        className="secondary"
        onClick={() => {
          rename(plan.start.name + " to " + plan.end.name);
          modal("save");
        }}
      >
        <Bookmark />
        Save trip
      </button>
      <button
        className="secondary"
        onClick={() => {
          copiedLink(false);
          modal("share");
        }}
      >
        <Share2 />
        Share & export
      </button>
    </>
  );
  const hasDifference = !!option || !!plan.cuts.length || !!preview;
  const showChosen =
    tab === "Scenario" || tab === "Disruptions" || tab === "Saved";
  const matchesPath =
    activeTrip &&
    match &&
    section(city, { edge: match.edge, whole: false }).some((edge) =>
      activeTrip.edges.includes(edge),
    );
  const mapAfter = pending
    ? (pendingRoute ?? null)
    : showChosen
      ? (option ?? display.after)
      : display.after;
  return (
    <div className="shell">
      <header>
        <a className="brand" href="./" title="World monitor">
          <img src="./mark.svg" alt="" />
          WorldSignal
        </a>
        <Region />
        <nav>
          {nav.map(([name, Icon, label]) => (
            <button
              key={name}
              className={tab === name ? "active" : ""}
              onClick={() => go(name)}
            >
              <Icon />
              {label}
              {name === "Disruptions" && !!feed.checked && (
                <i>{feed.items.length}</i>
              )}
            </button>
          ))}
        </nav>
        <div className="status">
          {hel ? (
            <button
              className={
                "live " +
                (speeds.busy ? "pending" : speeds.fresh.length ? "" : "error")
              }
              onClick={() => go("Disruptions")}
            >
              <i />
              {speeds.busy
                ? "Checking"
                : speeds.fresh.length
                  ? "Speeds live"
                  : "No speeds"}
            </button>
          ) : (
            <button
              className={
                "live " + (feed.error ? "error" : feed.checked ? "" : "pending")
              }
              onClick={() => go("Disruptions")}
              title={
                feed.checked
                  ? "TfL checked at " + time(feed.checked)
                  : "TfL road disruptions"
              }
            >
              <i />
              {feed.error
                ? feed.checked
                  ? "Stale feed"
                  : "TfL offline"
                : feed.checked
                  ? "TfL live"
                  : "Connecting"}
            </button>
          )}
          <Clock />
          <button
            className="guideButton"
            aria-label="How to use WorldSignal"
            onClick={() => modal("guide")}
          >
            <CircleHelp />
            <span>Guide</span>
          </button>
        </div>
      </header>
      <main>
        <div className="mapDesk">
          <div className="mapFrame">
            <MapView
              speeds={
                tab === "Disruptions"
                  ? speeds.fresh
                  : planning
                    ? speeds.near.map((r) => r.reading)
                    : []
              }
              sensor={sensor}
              inspectSpeed={inspectSpeed}
              city={city}
              plan={firstPin ? { ...plan, cuts: [] } : visible}
              before={
                firstPin || mapMode === "selected" ? null : display.before
              }
              after={
                firstPin
                  ? null
                  : mapMode === "usual"
                    ? display.before
                    : mapAfter
              }
              mapMode={mapMode}
              fresh={firstPin}
              pinPoint={point}
              alternative={!!option && showChosen && !preview}
              incidents={
                tab === "Disruptions" && !selected
                  ? visibleReports.map((x) => x.incident)
                  : planning && activeTrip
                    ? orderedReports
                        .filter((r) => r.meters <= 250)
                        .map((r) => r.incident)
                    : feed.items
              }
              view={view}
              onPick={
                isDraft
                  ? () =>
                      notify(
                        "Apply or exit the analysis before editing streets.",
                      )
                  : mapPick
              }
              onCut={(cut) => {
                if (isDraft) {
                  focus({ point: center(city, cut), zoom: 16 });
                  return;
                }
                review(cut);
              }}
              onHospital={
                isDraft
                  ? (node, name) => {
                      focus({ point: streets.nodes[node], zoom: 16 });
                      notify(name);
                    }
                  : onHospital
              }
              onIncident={
                isDraft
                  ? (i) => {
                      focus({ point: i.point, zoom: 16 });
                      notify(i.title + " · " + i.category + " · " + i.severity);
                    }
                  : see
              }
              showHospitals={
                tab === "Access" ||
                analyst.answer?.result.intent.action === "access"
              }
              showFeed={
                tab === "Disruptions" ||
                analyst.answer?.result.intent.action === "reports"
              }
              selecting={
                mode
                  ? "Pick " +
                    (mode === "close"
                      ? "a road to close"
                      : mode === "start"
                        ? "an origin"
                        : "a destination") +
                    " on the map"
                  : ""
              }
              preview={preview}
              cancel={cancel}
              credits={() => modal("info")}
            />
            {planning && hasDifference && (
              <div
                className="switcher"
                role="group"
                aria-label="Map comparison"
              >
                {(["usual", "both", "selected"] as const).map((m, i) => (
                  <button
                    key={m}
                    aria-pressed={mapMode === m}
                    onClick={() => compareMap(m)}
                  >
                    {["Usual", "Both", option ? "Backup" : "Detour"][i]}
                  </button>
                ))}
              </div>
            )}
            {isDraft && (
              <button className="draftFlag" onClick={() => go("Scenario")}>
                Analysis preview <X />
              </button>
            )}
          </div>
        </div>
        <aside className={collapsed ? "collapsed" : ""}>
          <button className="toggle" onClick={() => collapse(!collapsed)}>
            {collapsed ? <Menu /> : <ChevronDown />}
            {collapsed
              ? "Show " + (tab === "Scenario" ? "trip" : tab)
              : "Hide panel"}
          </button>
          <article ref={panel}>
            {tab !== "Scenario" && tab !== "Analyst" && tab !== "Scan" && (
              <button className="back" onClick={() => go("Scenario")}>
                <ArrowLeft />
                Back to trip
              </button>
            )}
            {tab === "Scan" && after && (
              <Scan
                city={city}
                plan={plan}
                primary={after}
                preview={review}
                back={() => go("Scenario")}
              />
            )}
            {tab === "Analyst" && (
              <>
                <Command a={analyst} show={openAnalysis} />
                <button className="accessLink" onClick={() => go("Access")}>
                  <Hospital />
                  Compare all hospital sites <ChevronRight />
                </button>
              </>
            )}

            {tab === "Analyst" && (
              <AnalystPanel
                a={analyst}
                city={city}
                plan={plan}
                feed={feed}
                focus={focus}
                close={() => go("Scenario")}
                apply={(p) => {
                  change(p);
                  go("Scenario");
                  notify("Applied to this scenario");
                }}
                see={see}
              />
            )}
            {tab === "Scenario" && (
              <Planner
                traffic={
                  hel ? (
                    <SpeedList
                      data={speeds}
                      pick={inspectSpeed}
                      compact
                      all={() => go("Disruptions")}
                    />
                  ) : null
                }
                key={
                  past.length +
                  "_" +
                  plan.start.node +
                  "_" +
                  plan.end.node +
                  "_" +
                  plan.cuts.map((c) => c.edge + String(c.whole)).join()
                }
                city={city}
                plan={plan}
                base={before}
                trip={after}
                mode={mode}
                choose={choose}
                change={change}
                sample={plan === sample}
                begin={begin}
                reset={reset}
                undo={() => {
                  if (past.length) {
                    const item = past[past.length - 1];
                    change(item.plan, false, item.backup);
                    historyOfPlans((h) => h.slice(0, -1));
                  }
                }}
                canUndo={!!past.length}
                feed={feed}
                details={see}
                preview={preview}
                show={review}
                apply={() => {
                  if (pending) change(pending);
                }}
                setPoint={setPoint}
                fresh={firstPin}
                point={point}
                clear={clear}
                focus={focus}
                option={option}
                select={(t, index) => {
                  if (location.hash)
                    history.replaceState(
                      null,
                      "",
                      location.pathname + location.search,
                    );
                  select(t && index ? { trip: t, index } : undefined);
                  focus({});
                }}
                scan={() => go("Scan")}
                info={() => modal("info")}
              />
            )}
            {tab === "Disruptions" && hel && (
              <SpeedList
                data={speeds}
                pick={inspectSpeed}
                selected={sensor}
                avoid={(edge) => review({ edge, whole: false })}
              />
            )}
            {tab === "Disruptions" && !hel && (
              <>
                <div className="row title">
                  <h2>TfL disruptions</h2>
                  <button
                    className="ic"
                    aria-label="Refresh feed"
                    disabled={feed.busy}
                    onClick={feed.refresh}
                  >
                    <RefreshCw className={feed.busy ? "spin" : ""} />
                  </button>
                </div>
                <p>
                  {feed.error
                    ? "Feed unavailable. " +
                      (feed.checked
                        ? "Showing previous reports."
                        : "Try refreshing.")
                    : feed.busy
                      ? "Checking TfL…"
                      : "Updates every 5 minutes."}{" "}
                  {feed.checked > 0 &&
                    "Checked " + time(feed.checked) + " London time."}
                </p>
                {selected ? (
                  <>
                    <button className="text" onClick={() => go("Disruptions")}>
                      ← All reports
                    </button>
                    <section className="reportDetail">
                      <h3>{selected.title}</h3>
                      <small>
                        {selected.category} · {selected.severity} ·{" "}
                        {fmt(selected.updated)}
                      </small>
                      {activeTrip && selectedDistance !== undefined && (
                        <p className="routeDistance">
                          <b>
                            {Math.round(selectedDistance)} m from your{" "}
                            {option ? "backup" : "route"}
                          </b>
                          <br />
                          {matchesPath
                            ? "Your route uses the matched road section. Check direction and timing below."
                            : match
                              ? "The matched section is off your route."
                              : "The exact section could not be matched. Check the report location."}
                        </p>
                      )}
                      <p>{selected.detail}</p>
                      <b>{selected.update}</b>
                      {selected.closed.map((s, i) => (
                        <p className="warning" key={i}>
                          Reported closed · {s}
                        </p>
                      ))}
                      <p>
                        Report locations are approximate. Select the affected
                        street on the map, then review the highlighted section.
                        A simulated closure blocks all directions on that
                        section.
                      </p>
                      {match ? (
                        <button
                          className="add"
                          onClick={() => {
                            review({ edge: match.edge, whole: false });
                          }}
                        >
                          Preview {road(city, match.edge)} ·{" "}
                          {Math.round(match.meters)} m away <ArrowRight />
                        </button>
                      ) : (
                        <p className="warning">
                          No matching street within 120 m. Choose the road
                          manually on the map.
                        </p>
                      )}
                    </section>
                  </>
                ) : (
                  <>
                    <div className="find">
                      <Search />
                      <input
                        placeholder="Filter reports"
                        value={feedSearch}
                        onChange={(e) => filter(e.target.value)}
                      />
                    </div>
                    {activeTrip && (
                      <label className="filter">
                        <input
                          type="checkbox"
                          checked={nearOnly}
                          onChange={(e) => setNearOnly(e.target.checked)}
                        />
                        Within 250 m of my {option ? "backup" : "route"} (
                        {orderedReports.filter((x) => x.meters <= 250).length})
                      </label>
                    )}
                    <p>
                      {activeTrip ? "Nearest to your route first. " : ""}Reports
                      never close a road automatically.
                    </p>
                    {visibleReports.map(({ incident: i, meters }) => (
                      <button
                        key={i.id}
                        className="entry"
                        onClick={() => see(i)}
                      >
                        <TriangleAlert />
                        <div>
                          <b>{i.title}</b>
                          <small>
                            {activeTrip &&
                              (meters < 1000
                                ? Math.round(meters) + " m · "
                                : (meters / 1000).toFixed(1) + " km · ")}
                            {i.category} · {i.severity}
                            {i.closed.length ? " · Closure reported" : ""}
                          </small>
                        </div>
                        <ChevronRight />
                      </button>
                    ))}
                    {!!feed.items.length && !visibleReports.length && (
                      <>
                        <p>No reports match these filters.</p>
                        <button
                          className="add"
                          onClick={() => {
                            filter("");
                            setNearOnly(false);
                          }}
                        >
                          Show all reports
                        </button>
                      </>
                    )}
                    {!feed.busy && !feed.error && !feed.items.length && (
                      <p>No active reports in the study area.</p>
                    )}
                  </>
                )}
                <button className="note" onClick={() => modal("info")}>
                  Powered by TfL Open Data · Credits
                </button>
              </>
            )}
            {tab === "Access" && (
              <Access
                city={city}
                plan={plan}
                banned={banned}
                select={(pin) => setPoint(pin, "end")}
              />
            )}
            {tab === "Saved" && (
              <>
                <h2>Saved trips</h2>
                <p>
                  Stored in this browser for the current street data version.
                </p>
                {saved.map((s, i) => (
                  <div className="saved" key={s.created}>
                    <button
                      className="entry"
                      onClick={() => {
                        change(s.plan, true, s.backup);
                        go("Scenario");
                      }}
                    >
                      <Bookmark />
                      <div>
                        <b>{s.name}</b>
                        <small>
                          {s.plan.start.name} → {s.plan.end.name}
                        </small>
                        <small>
                          {s.backup ? "Backup · " : ""}
                          {s.plan.cuts.length} closures · {fmt(s.created)}
                        </small>
                      </div>
                    </button>
                    <button
                      className="ic"
                      title="Delete trip"
                      onClick={() => {
                        if (confirm("Delete “" + s.name + "”?"))
                          persist(saved.filter((x) => x !== s));
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                ))}
                {!saved.length && (
                  <p>Set up a trip and use Save trip to keep it here.</p>
                )}
                <button className="add" onClick={() => go("Scenario")}>
                  Return to trip
                </button>
              </>
            )}
            {planning && <footer className="mobileActions">{actions}</footer>}
          </article>
          {planning && <footer className="desktopActions">{actions}</footer>}
        </aside>
      </main>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {popup === "share" && (
        <Modal title="Share this trip" close={() => modal(null)}>
          <p>
            {plan.start.name} → {plan.end.name}
          </p>
          <button className="entry" onClick={() => download(true)}>
            <FileDown />
            <div>
              <b>Download trip report</b>
              <small>
                Open offline, print or send. Includes the route, times and
                nearby reports.
              </small>
            </div>
            <Download />
          </button>
          {shareLink && (
            <button
              className="entry"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(shareLink)
                  .then(() => copiedLink(true))
                  .catch(() => window.prompt("Copy trip link", shareLink)) ??
                window.prompt("Copy trip link", shareLink)
              }
            >
              <Link2 />
              <div>
                <b>{copied ? "Copied link" : "Copy trip link"}</b>
                <small>
                  {["localhost", "127.0.0.1"].includes(location.hostname)
                    ? "Local address. Use the report to share outside this device."
                    : "Includes your pins and closures. Live reports update on opening."}
                </small>
              </div>
              <ChevronRight />
            </button>
          )}
          <button className="entry" onClick={() => download(false)}>
            <Download />
            <div>
              <b>Export GeoJSON</b>
              <small>
                Use route geometry and closure segments in GIS tools.
              </small>
            </div>
            <ChevronRight />
          </button>
        </Modal>
      )}
      {popup === "save" && (
        <Modal title="Save trip" close={() => modal(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                name.trim() &&
                persist([
                  {
                    name: name.trim(),
                    plan,
                    backup: choice?.index,
                    created: new Date().toISOString(),
                  },
                  ...saved,
                ])
              ) {
                notify("Saved in this browser");
                modal(null);
              }
            }}
          >
            <label>
              Trip name
              <input
                autoFocus
                maxLength={80}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <p>
              {plan.start.name} → {plan.end.name} · {plan.cuts.length} closures
            </p>
            <button className="primary" disabled={!name.trim()}>
              <Check />
              Save trip
            </button>
          </form>
        </Modal>
      )}
      {popup === "guide" && (
        <Modal title="How to use WorldSignal" close={() => modal(null)}>
          <Guide
            start={() => {
              modal(null);
              begin();
            }}
            scan={
              after
                ? () => {
                    modal(null);
                    go("Scan");
                  }
                : undefined
            }
            traffic={() => {
              modal(null);
              go("Disruptions");
            }}
            info={() => modal("info")}
          />
        </Modal>
      )}
      {popup === "info" && (
        <Modal title="Data & method" close={() => modal(null)}>
          <h3>{areaName} · car travel</h3>
          <p>
            Pick A and B by street, landmark or map. Click a road to choose a
            pin or preview a closure.{" "}
            {!hel && "A postcode lookup sends that postcode to Postcodes.io."}{" "}
            Browser location is used only on request. Endpoints snap to a nearby
            road node. Compare fastest paths through the local network before
            and after excluding the highlighted segments.
          </p>
          <p>
            The model uses mapped speeds or road class defaults. It respects
            mapped one-way streets, with no signal waits, congestion, timed
            rules, turn restrictions or routes beyond the boundary. Estimates
            are for exploration only. Do not use for navigation or emergency
            response.
          </p>
          <h3>
            Street snapshot · {fmt(streets.date)} {streets.date.slice(0, 4)}
          </h3>
          <p>
            {streets.edges.length.toLocaleString()} street segments ·{" "}
            <a href="https://www.openstreetmap.org/copyright">
              © OpenStreetMap contributors, ODbL
            </a>
            . Map tiles by <a href="https://openfreemap.org">OpenFreeMap</a> and
            © OpenMapTiles. Map tiles and routing data may differ.
          </p>
          {hel ? (
            <>
              <h3>Traffic measurements</h3>
              <p>
                Source: Fintraffic /{" "}
                <a href="https://www.digitraffic.fi/en/">Digitraffic</a>, CC BY
                4.0. Five-minute means refresh every three minutes. Readings
                older than 15 minutes are excluded. The route filter checks
                distance within 100 m and travel direction within 30 degrees.
                Parallel roads can match. Estimated trip times use mapped
                speeds.
              </p>
            </>
          ) : (
            <>
              <h3>Analyst privacy</h3>
              <p>
                Typed questions and the active endpoint and closure names are
                sent to NVIDIA for interpretation. The map, report filtering,
                quick tools and routing calculations run locally. Model output
                is validated before preview.
              </p>
              <h3>UK postcode lookup</h3>
              <p>
                Geocoding by <a href="https://postcodes.io/">Postcodes.io</a>{" "}
                using the ONS Postcode Directory. Contains OS data © Crown
                copyright and database right and National Statistics data ©
                Crown copyright and database right. A postcode may cover several
                buildings.
              </p>
              <h3>Powered by TfL Open Data</h3>
              <p>
                <a href={source}>TfL road reports</a> refresh every five minutes
                and may be cached or delayed. They never change routes
                automatically. Contains OS data © Crown copyright and database
                rights 2016. Geomni UK Map data © and database rights [2019].
              </p>
              <p>
                On configured local installations, Check live drive sends the
                two snapped pins to TomTom for a separate current-traffic
                estimate. The link to Google Maps sends your two pins when
                opened.
              </p>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
async function start() {
  root.render(
    <div className="loading">
      <img src="./mark.svg" alt="" />
      Loading {areaName} streets…
    </div>,
  );
  try {
    const [roads, places] = await Promise.all(
      ["streets", "places"].map(async (f) => {
        if (
          (import.meta.env.PROD || area === "london") &&
          typeof DecompressionStream !== "undefined"
        ) {
          const response = await fetch("./" + prefix + f + ".bin");
          if (response.ok && response.body)
            return new Response(
              response.body.pipeThrough(new DecompressionStream("gzip")),
            ).json();
        }
        const r = await fetch("./" + prefix + f + ".json");
        if (!r.ok) throw Error("Missing " + f);
        return r.json();
      }),
    );
    if (!location.search && location.hash.startsWith("#trip=")) {
      try {
        const old = JSON.parse(
          new TextDecoder().decode(
            Uint8Array.from(
              atob(
                location.hash.slice(6).replace(/-/g, "+").replace(/_/g, "/"),
              ),
              (c) => c.charCodeAt(0),
            ),
          ),
        );
        if (old.date !== roads.date) {
          location.replace(location.pathname + "?area=central" + location.hash);
          return;
        }
      } catch {}
    }
    document.title = "WorldSignal · " + areaName;
    root.render(<App city={build(roads, places)} />);
  } catch (e) {
    root.render(
      <div className="loading">
        Could not load street data.{" "}
        <a href="?area=central">Use the smaller London map</a>{" "}
        <button onClick={() => location.reload()}>Retry</button> {String(e)}
      </div>,
    );
  }
}
start();
