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
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  Ban,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Crosshair,
  Download,
  FolderOpen,
  Hospital,
  Info,
  MapPin,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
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
import { Command, AnalystPanel, useAnalyst } from "./Analyst";
import MapView, { type View } from "./MapView";
import {
  analyze,
  build,
  center,
  duration,
  geojson,
  inside,
  km,
  reports,
  road,
  section,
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
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const source = "https://api.tfl.gov.uk/Road/all/Disruption";
const fmt = (d: string) =>
  d
    ? new Date(d).toLocaleString("en-GB", {
        timeZone: "Europe/London",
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
      {time(now)} <small>LDN</small>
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
    refresh();
    const t = setInterval(refresh, 300000);
    return () => {
      clearInterval(t);
      controller.current?.abort();
    };
  }, [refresh]);
  return { ...data, busy, error, refresh };
}
type Tab = "Scenario" | "Disruptions" | "Access" | "Saved" | "Analyst";
type Mode = "start" | "end" | "close" | null;
type Saved = { name: string; plan: Plan; created: string };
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
function Itinerary({ city, trip }: { city: City; trip: Trip }) {
  const segments: string[] = [];
  for (const e of trip.edges) {
    const n = city.streets.edges[e][2];
    if (n && n !== segments.at(-1)) segments.push(n);
  }
  return (
    <ol className="itinerary">
      {segments.map((n, i) => (
        <li key={i}>{n}</li>
      ))}
    </ol>
  );
}
function TripSummary({
  city,
  before,
  after,
  cuts,
}: {
  city: City;
  before: Trip | null;
  after: Trip | null;
  cuts: number;
}) {
  const diff =
    after && before ? Math.round(after.seconds - before.seconds) : null;
  return (
    <section className="summary">
      <div className="row">
        <h3>Route impact</h3>
        <span className="tag">Free flow</span>
      </div>
      {diff === null ? (
        <p className="warning">
          {before
            ? "No route with these closures. Try removing a section."
            : "No route in this network. Move a pin to another street."}
        </p>
      ) : (
        <>
          <div className="impact">
            <strong className={diff ? "warm" : ""}>
              {diff ? "+" + duration(diff) : "No change"}
            </strong>
            {!!diff && (
              <span>
                +{Math.round((diff / before!.seconds) * 100)}% travel time
              </span>
            )}
          </div>
          {([before!, after!] as Trip[]).map((trip, i) => (
            <div className={"measure " + (i ? "scenario" : "")} key={i}>
              <div className="row">
                <span>{i ? "Scenario" : "Baseline"}</span>
                <small>{km(trip.meters)}</small>
                <b>{duration(trip.seconds)}</b>
              </div>
              <div className="bar">
                <div
                  style={{
                    width:
                      (after!.seconds
                        ? (100 * trip.seconds) / after!.seconds
                        : 0) + "%",
                  }}
                />
              </div>
            </div>
          ))}
          {!cuts ? (
            <p>Add a closure to measure a detour.</p>
          ) : (
            !diff && (
              <p>These closures leave the fastest travel time unchanged.</p>
            )
          )}
        </>
      )}
      {after && (
        <details>
          <summary>
            <ChevronRight size={15} />
            Compare street lists
          </summary>
          <div className="compare">
            {[before, after].map((t, i) => (
              <div key={i}>
                <b>{i ? "Scenario" : "Baseline"}</b>
                {t && <Itinerary city={city} trip={t} />}
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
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
  const [tab, setTab] = useState<Tab>("Scenario"),
    [plan, update] = useState(sample),
    [view, focus] = useState<View>({});
  const { before, after, banned } = useMemo(
    () => analyze(city, plan),
    [city, plan],
  );
  const [mode, pick] = useState<Mode>(null),
    [query, search] = useState(""),
    [preview, show] = useState<Closure>(),
    [report, openReport] = useState<string>();
  const [popup, modal] = useState<"save" | "info" | null>(null),
    [notice, say] = useState(""),
    [name, rename] = useState(""),
    [collapsed, collapse] = useState(false);
  const [feedSearch, filter] = useState("");
  const panel = useRef<HTMLElement>(null);
  const key = "citypulse.saved." + streets.date;
  const [saved, store] = useState<Saved[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || "[]");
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
  const display = useMemo(
    () => (visible === plan ? { before, after } : analyze(city, visible)),
    [visible, plan, before, after],
  );
  const isDraft = visible !== plan && tab === "Analyst" && !!analyst.draft;

  const selected = feed.items.find((r) => r.id === report),
    match = selected && city.matchReport(selected);
  const results = useMemo(
    () => city.search(query, mode === "close"),
    [query, city, mode],
  );
  useEffect(() => {
    if (preview || mode) {
      collapse(false);
      panel.current
        ?.querySelector(".confirm, .results")
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [preview, mode]);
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
    search("");
    show(undefined);
  }
  function go(t: Tab) {
    if (t !== "Analyst") {
      analyst.reset();
      analyst.write("");
    }
    cancel();
    setTab(t);
    collapse(false);
    openReport(undefined);
    panel.current?.scrollTo(0, 0);
    if (t === "Disruptions" || t === "Access") focus({ overview: true });
    else focus({});
  }
  function change(p: Plan) {
    cancel();
    update(p);
    focus({});
  }
  function reset() {
    analyst.write("");
    change(sample);
    go("Scenario");
  }
  function choose(m: Mode) {
    cancel();
    if (mode !== m) pick(m);
  }
  function setPoint(pin: Pin, slot: "start" | "end") {
    if (plan[slot === "start" ? "end" : "start"].node === pin.node) {
      notify("Choose a different street point for the other end.");
      return;
    }
    change({ ...plan, [slot]: pin });
    go("Scenario");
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
    go("Scenario");
    show(cut);
    focus({ point: p, zoom: 16 });
  }
  function mapPick(p: Point) {
    if (!inside(p, streets.bounds)) {
      notify(
        "Outside the study area. Choose a road inside the dashed boundary.",
      );
      return;
    }
    if (!mode || mode === "close") {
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
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(geojson(city, plan), null, 2)], {
        type: "application/geo+json",
      }),
    );
    const a = document.createElement("a");
    a.download = "citypulse-london.geojson";
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !popup) cancel();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [popup]);
  const nav = [
    ["Scenario", Route],
    ["Analyst", SquareTerminal],
    ["Disruptions", Radio],
    ["Access", Hospital],
    ["Saved", FolderOpen],
  ] as const;
  function endpoint(slot: "start" | "end") {
    const pin = plan[slot];
    return (
      <div className={"endpoint " + slot + (mode === slot ? " active" : "")}>
        <span>{slot === "start" ? "A" : "B"}</span>
        {mode === slot ? (
          <input
            aria-label={"Search " + slot}
            autoFocus
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0])
                setPoint(city.pinFor(results[0]), slot);
            }}
            placeholder="Find a street or place"
          />
        ) : (
          <button title={"Change " + slot} onClick={() => choose(slot)}>
            {pin.name}
          </button>
        )}
        <button
          className="ic"
          aria-label={"Pick " + slot + " on map"}
          title="Type or select on map"
          onClick={() => choose(slot)}
        >
          {mode === slot ? <X /> : <Crosshair />}
        </button>
      </div>
    );
  }
  return (
    <div className="shell">
      <header>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          CityPulse
        </div>
        <nav>
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              className={tab === name ? "active" : ""}
              onClick={() => go(name)}
            >
              <Icon />
              {name}
              {name === "Disruptions" && !!feed.checked && (
                <i>{feed.items.length}</i>
              )}
            </button>
          ))}
        </nav>
        <div className="status">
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
          <Clock />
          <button
            className="ic"
            aria-label="Data and method"
            onClick={() => modal("info")}
          >
            <CircleHelp />
          </button>
        </div>
      </header>
      <main>
        <div className="mapDesk">
          <div className="mapFrame">
            <MapView
              city={city}
              plan={visible}
              before={display.before}
              after={display.after}
              incidents={feed.items}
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
                go("Scenario");
                focus({ point: center(city, cut), zoom: 16 });
                show(cut);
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
            {isDraft && (
              <button className="draftFlag" onClick={() => go("Scenario")}>
                Analysis preview <X />
              </button>
            )}
          </div>
          <Command a={analyst} show={openAnalysis} />
        </div>
        <aside className={collapsed ? "collapsed" : ""}>
          <button className="toggle" onClick={() => collapse(!collapsed)}>
            {collapsed ? <Menu /> : <ChevronDown />}
            {collapsed ? "Show " + tab : "Hide panel"}
          </button>
          <article ref={panel}>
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
              <>
                <div className="row title">
                  <h2>Road closures</h2>
                  <button
                    className="ic"
                    title="Reset to example"
                    aria-label="Reset to example"
                    onClick={reset}
                  >
                    <RotateCcw />
                  </button>
                </div>
                <div className="row subhead">
                  Trip endpoints
                  <button
                    className="text"
                    onClick={() =>
                      change({ ...plan, start: plan.end, end: plan.start })
                    }
                  >
                    <ArrowDownUp />
                    Swap
                  </button>
                </div>
                <div className="endpoints">
                  {endpoint("start")}
                  {endpoint("end")}
                </div>
                {(mode === "start" || mode === "end") && (
                  <div className="results">
                    {results.map((p, i) => (
                      <button
                        key={i}
                        onClick={() => setPoint(city.pinFor(p), mode)}
                      >
                        <MapPin />
                        {p[2]}
                        <small>{p[3]}</small>
                      </button>
                    ))}
                    {!results.length && (
                      <p>No match. Pick a point on the map.</p>
                    )}
                  </div>
                )}
                <div className="row subhead">
                  Simulated closures{" "}
                  <span className="count">{plan.cuts.length}</span>
                  {!!plan.cuts.length && (
                    <button
                      className="text last"
                      onClick={() => change({ ...plan, cuts: [] })}
                    >
                      Clear all
                    </button>
                  )}
                </div>
                {plan.cuts.map((c, i) => (
                  <div className="cutrow" key={i}>
                    <Ban />
                    <button
                      onClick={() => {
                        cancel();
                        focus({ point: center(city, c), zoom: 16 });
                        show(c);
                      }}
                    >
                      {road(city, c.edge)}
                      <small>
                        {c.whole ? "Named stretch" : "Street section"}
                      </small>
                    </button>
                    <button
                      className="ic"
                      title="Remove closure"
                      aria-label="Remove closure"
                      onClick={() =>
                        change({
                          ...plan,
                          cuts: plan.cuts.filter((x) => x !== c),
                        })
                      }
                    >
                      <X />
                    </button>
                  </div>
                ))}
                {preview ? (
                  <div className="confirm">
                    <div className="row">
                      <b>{road(city, preview.edge)}</b>
                      <button
                        className="ic"
                        title="Cancel preview"
                        onClick={() => {
                          cancel();
                          focus({});
                        }}
                      >
                        <X />
                      </button>
                    </div>
                    <p>
                      Highlighted in amber · {section(city, preview).length}{" "}
                      mapped segments
                    </p>
                    {!!streets.edges[preview.edge][2] && (
                      <label>
                        <input
                          type="checkbox"
                          checked={preview.whole}
                          onChange={() =>
                            show({ ...preview, whole: !preview.whole })
                          }
                        />
                        Include adjoining same-name sections
                      </label>
                    )}
                    {plan.cuts.some((c) => c.edge === preview.edge) ? (
                      <button
                        className="primary"
                        onClick={() =>
                          change({
                            ...plan,
                            cuts: plan.cuts.map((c) =>
                              c.edge === preview.edge ? preview : c,
                            ),
                          })
                        }
                      >
                        Update closure
                      </button>
                    ) : (
                      <button
                        className="primary"
                        disabled={section(city, preview).every((id) =>
                          banned.has(id),
                        )}
                        onClick={() =>
                          change({ ...plan, cuts: [...plan.cuts, preview] })
                        }
                      >
                        Apply closure
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    className={"add " + (mode === "close" ? "on" : "")}
                    onClick={() => choose("close")}
                  >
                    {mode === "close" ? (
                      <>
                        <X />
                        Cancel selection
                      </>
                    ) : (
                      <>
                        <Plus />
                        Add closure
                      </>
                    )}
                  </button>
                )}
                {mode === "close" && (
                  <div className="results">
                    <div className="find">
                      <Search />
                      <input
                        autoFocus
                        aria-label="Find road to close"
                        placeholder="Find a road or bridge"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                      />
                    </div>
                    {results.map((p, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          const edge = city.roadId(p[2]);
                          if (edge === undefined) return;
                          cancel();
                          show({ edge, whole: /\bbridge$/i.test(p[2]) });
                          focus({ point: [p[0], p[1]], zoom: 15.5 });
                        }}
                      >
                        <Ban />
                        {p[2]}
                      </button>
                    ))}
                    {!results.length && (
                      <p>Choose a road directly on the map.</p>
                    )}
                  </div>
                )}
                <TripSummary
                  city={city}
                  before={before}
                  after={after}
                  cuts={plan.cuts.length}
                />
                <button className="note" onClick={() => modal("info")}>
                  <Info />
                  Estimates exclude traffic and signal delays.
                </button>
              </>
            )}
            {tab === "Disruptions" && (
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
                            go("Scenario");
                            show({ edge: match.edge, whole: false });
                            focus({
                              point:
                                streets.nodes[streets.edges[match.edge][0]],
                              zoom: 16,
                            });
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
                    <p>
                      Reports are advisory. Select one to inspect it or model a
                      closure.
                    </p>
                    {feed.items
                      .filter((i) =>
                        (i.title + i.detail + i.category)
                          .toLowerCase()
                          .includes(feedSearch.toLowerCase()),
                      )
                      .map((i) => (
                        <button
                          key={i.id}
                          className="entry"
                          onClick={() => see(i)}
                        >
                          <TriangleAlert />
                          <div>
                            <b>{i.title}</b>
                            <small>
                              {i.category} · {i.severity}
                              {i.closed.length ? " · Closure reported" : ""}
                            </small>
                          </div>
                          <ChevronRight />
                        </button>
                      ))}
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
                <h2>Saved scenarios</h2>
                <p>
                  Stored in this browser for the current street data version.
                </p>
                {saved.map((s, i) => (
                  <div className="saved" key={s.created}>
                    <button
                      className="entry"
                      onClick={() => {
                        change(s.plan);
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
                          {s.plan.cuts.length} closures · {fmt(s.created)}
                        </small>
                      </div>
                    </button>
                    <button
                      className="ic"
                      title="Delete scenario"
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
                  <p>Set up a trip and use Save scenario to keep it here.</p>
                )}
                <button className="add" onClick={() => go("Scenario")}>
                  Return to trip
                </button>
              </>
            )}
          </article>
          {tab === "Scenario" && (
            <footer>
              <button
                className="primary"
                onClick={() => {
                  rename(
                    plan.cuts.length
                      ? road(city, plan.cuts[0].edge)
                      : plan.start.name + " to " + plan.end.name,
                  );
                  modal("save");
                }}
              >
                <Bookmark />
                Save scenario
              </button>
              <button
                className="secondary"
                onClick={download}
                title="Download GeoJSON"
              >
                <Download />
                Export
              </button>
            </footer>
          )}
        </aside>
      </main>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {popup === "save" && (
        <Modal title="Save scenario" close={() => modal(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                name.trim() &&
                persist([
                  {
                    name: name.trim(),
                    plan,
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
              Scenario name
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
              Save scenario
            </button>
          </form>
        </Modal>
      )}
      {popup === "info" && (
        <Modal title="Data & method" close={() => modal(null)}>
          <h3>Central London · car travel</h3>
          <p>
            Pick A and B by street, landmark or map. Click a road to preview a
            closure. Endpoints snap to a nearby road node. Compare fastest paths
            through the local network before and after excluding the highlighted
            segments.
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
          <h3>Analyst privacy</h3>
          <p>
            Typed questions and the active endpoint and closure names are sent
            to NVIDIA for interpretation. The map, report filtering, quick tools
            and routing calculations run locally. Model output is validated
            before preview.
          </p>
          <h3>Powered by TfL Open Data</h3>
          <p>
            <a href={source}>TfL road reports</a> refresh every five minutes and
            may be cached or delayed. They never change routes automatically.
            Contains OS data © Crown copyright and database rights 2016. Geomni
            UK Map data © and database rights [2019].
          </p>
        </Modal>
      )}
    </div>
  );
}
async function start() {
  root.render(
    <div className="loading">
      <img src="/mark.svg" alt="" />
      Loading London’s street network…
    </div>,
  );
  try {
    const [roads, places] = await Promise.all(
      ["streets", "places"].map(async (f) => {
        const r = await fetch("/" + f + ".json");
        if (!r.ok) throw Error("Missing " + f);
        return r.json();
      }),
    );
    root.render(<App city={build(roads, places)} />);
  } catch (e) {
    root.render(
      <div className="loading">
        Could not load street data.{" "}
        <button onClick={() => location.reload()}>Retry</button> {String(e)}
      </div>,
    );
  }
}
start();
