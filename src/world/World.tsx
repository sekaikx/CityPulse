import { createRoot } from "react-dom/client";
import {
  useEffect,
  useRef,
  useState,
  useMemo,
  useCallback,
  type ReactNode,
} from "react";
import {
  Globe2,
  Newspaper,
  Bookmark,
  Eye,
  Search,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Radio,
  Route,
  FileText,
  CircleHelp,
  X,
  ArrowLeft,
  ArrowUpRight,
  Download,
  Check,
  MapPin,
  Activity,
  WifiOff,
  Flame,
  Waves,
  CloudLightning,
  Triangle,
  Layers,
  Plus,
  LoaderCircle,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./world.css";
import {
  sources,
  day,
  providers,
  merge,
  loadSource,
  safeUrl,
  distance,
} from "./feeds";
import {
  countryName,
  belongs,
  centers,
  lands,
  locate,
  position,
} from "./atlas";
import AtlasMap, { colors } from "./AtlasMap";
import type { Signal, Point, Source, Kind } from "./types";

const icons = {
  Earthquake: Activity,
  Internet: WifiOff,
  Fire: Flame,
  Flood: Waves,
  Storm: CloudLightning,
  Volcano: Triangle,
  Other: Layers,
};
const kinds = Object.keys(icons) as Kind[];
const name = (s: Signal) =>
  s.kind === "Internet" ? s.location + " · Connectivity anomaly" : s.title;
const fmt = (n: number) =>
  new Date(n).toISOString().slice(0, 16).replace("T", " ") + " UTC";
function since(t: number, now: number) {
  const mins = Math.max(0, Math.floor((now - t) / 60000));
  return mins < 1
    ? "Just now"
    : mins < 60
      ? mins + "m ago"
      : mins < 1440
        ? Math.floor(mins / 60) + "h ago"
        : Math.floor(mins / 1440) + "d ago";
}
function useLocal<T>(key: string, valid: (x: any) => boolean) {
  const [items, put] = useState<T[]>(() => {
    try {
      const a = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(a) ? a.filter(valid) : [];
    } catch {
      return [];
    }
  });
  const [failed, fail] = useState(false);
  function save(a: T[]) {
    put(a);
    try {
      localStorage.setItem(key, JSON.stringify(a));
      fail(false);
    } catch {
      fail(true);
    }
  }
  return [items, save, failed] as const;
}
type Status = {
  items: Signal[];
  checked: number;
  error: boolean;
  busy: boolean;
};
function useWorld() {
  const [feeds, set] = useState<Record<Source, Status>>(
    () =>
      Object.fromEntries(
        sources.map((s) => [
          s,
          { items: [] as Signal[], checked: 0, error: false, busy: true },
        ]),
      ) as Record<Source, Status>,
  );
  const request = useRef<AbortController | null>(null);
  const [now, tick] = useState(Date.now);
  const refresh = useCallback(() => {
    request.current?.abort();
    const ctrl = (request.current = new AbortController()),
      n = Date.now();
    tick(n);
    for (const source of sources) {
      const update = (patch: Partial<Status>) => {
        if (!ctrl.signal.aborted)
          set((old) => ({ ...old, [source]: { ...old[source], ...patch } }));
      };
      update({ busy: true });
      loadSource(
        source,
        n,
        AbortSignal.any([ctrl.signal, AbortSignal.timeout(20000)]),
      )
        .then((items) =>
          update({
            items: items.map(locate),
            checked: Date.now(),
            busy: false,
            error: false,
          }),
        )
        .catch(() => update({ error: true, busy: false }));
    }
  }, []);
  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, 300000),
      clock = setInterval(() => tick(Date.now()), 30000);
    return () => {
      request.current?.abort();
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [refresh]);
  const all = useMemo(
    () =>
      merge(sources.flatMap((s) => feeds[s].items)).filter(
        (r) => r.time >= now - 7 * day,
      ),
    [feeds, now],
  );
  return {
    all,
    feeds,
    refresh,
    now,
    busy: sources.some((s) => feeds[s].busy),
    ok: sources.filter((s) => feeds[s].checked && !feeds[s].error).length,
  };
}
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="flexRow">
          <h2>{title}</h2>
          <button className="iconBtn" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
function Evidence({ r }: { r: Signal }) {
  return (
    <div className="evidence">
      {[{ source: r.source, url: r.url }, ...(r.links || [])].map(
        (l) =>
          safeUrl(l.url) && (
            <a key={l.url} target="_blank" rel="noreferrer" href={l.url}>
              {l.source} <ArrowUpRight />
            </a>
          ),
      )}
    </div>
  );
}
function Brief({
  items,
  now,
  stale,
}: {
  items: Signal[];
  now: number;
  stale: Source[];
}) {
  const [enabled, enable] = useState(false),
    [text, write] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const ctrl = useRef(new AbortController());
  useEffect(() => {
    if (
      import.meta.env.MODE !== "static" &&
      ["127.0.0.1", "localhost"].includes(location.hostname)
    )
      fetch("/api/brief", {
        headers: { "X-CityPulse": "1" },
        signal: ctrl.current.signal,
      })
        .then((r) => r.json())
        .then((d) => enable(d.configured === true))
        .catch(() => {});
    return () => ctrl.current.abort();
  }, []);
  async function ask() {
    fail("");
    wait(true);
    try {
      const response = await fetch("/api/brief", {
        method: "POST",
        signal: AbortSignal.any([
          ctrl.current.signal,
          AbortSignal.timeout(40000),
        ]),
        headers: { "Content-Type": "application/json", "X-CityPulse": "1" },
        body: JSON.stringify({
          events: items.map((r) => ({
            title: name(r).slice(0, 180),
            location: r.location.slice(0, 120),
            source: r.source,
            detail: (r.metric + " · " + r.detail).slice(0, 600),
            when: fmt(r.time),
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.brief)
        throw Error(result.error || "Summary unavailable.");
      write(result.brief);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function download() {
    const rows = [
      "CityPulse / Situation brief",
      fmt(now),
      stale.length
        ? "Sources unavailable or stale at export: " + stale.join(", ")
        : "",
      text ? "NVIDIA summary · verify against the sources below\n" + text : "",
      ...items.map(
        (r, i) =>
          "[" +
          (i + 1) +
          "] " +
          name(r) +
          " · " +
          r.metric +
          "\n" +
          fmt(r.time) +
          " · " +
          r.kind +
          " · " +
          r.location +
          "\n" +
          r.detail +
          "\n" +
          [r, ...(r.links || [])].map((l) => l.source + " " + l.url).join("\n"),
      ),
    ];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([rows.filter(Boolean).join("\n\n")], {
        type: "text/plain;charset=utf-8",
      }),
    );
    link.download =
      "CityPulse-brief-" + new Date(now).toISOString().slice(0, 10) + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <>
      <p>
        {items.length} selected {items.length === 1 ? "report" : "reports"} ·{" "}
        {fmt(now)}. Check each source before acting.
      </p>
      {stale.length > 0 && (
        <p className="warning">
          Unavailable or stale feeds · {stale.join(", ")}
        </p>
      )}
      <div className="briefActions">
        <button className="whiteBtn" onClick={download}>
          <Download /> Download brief
        </button>
        {enabled && !text && (
          <button className="edgeBtn" disabled={busy} onClick={ask}>
            {busy ? <LoaderCircle className="spin" /> : <FileText />}
            {busy ? "Summarizing…" : "Summarize with NVIDIA"}
          </button>
        )}
      </div>
      {enabled && !text && (
        <p className="small">
          Summarizing sends only the listed public event details to NVIDIA.
        </p>
      )}
      {error && (
        <p className="warning" role="alert">
          {error} The source list is still available.
        </p>
      )}
      {text && (
        <section className="digest">
          <b>NVIDIA summary · verify citations</b>
          <p>{text}</p>
        </section>
      )}
      {items.map((r, i) => (
        <div key={r.id} className="briefRow">
          <b>
            [{i + 1}] {name(r)}
          </b>
          <small>
            {r.metric} · {fmt(r.time)}
          </small>
          <p>{r.detail}</p>
          <Evidence r={r} />
        </div>
      ))}
    </>
  );
}
type Tab = "Monitor" | "Watchlist" | "Saved";
type Focus = { point: Point; zoom: number };
function World() {
  const { all, now, feeds, busy, ok, refresh } = useWorld();
  const [tab, switchTab] = useState<Tab>("Monitor"),
    [query, search] = useState(""),
    [country, setCountry] = useState(""),
    [days, range] = useState(7),
    [kind, category] = useState<Kind | "">(""),
    [selected, select] = useState<Signal>(),
    [focus, aim] = useState<Focus>(),
    [bin, selectBin] = useState<number>(),
    [dialog, show] = useState<"guide" | "sources" | "watch" | "brief" | null>(
      null,
    );
  const [saved, save, failed] = useLocal<Signal>(
    "citypulse.reports.v1",
    (v) =>
      typeof v?.title === "string" &&
      typeof v.id === "string" &&
      sources.includes(v.source) &&
      kinds.includes(v.kind) &&
      Number.isFinite(v.time) &&
      !!safeUrl(v.url),
  );
  const [watch, follow, warn] = useLocal<string>(
    "citypulse.countries.v1",
    (v) => typeof v === "string" && centers.has(v),
  );
  const [picked, pickReports] = useState<Signal[]>([]);
  const [brief, collect] = useState<Signal[]>([]),
    [created, stamp] = useState(now),
    [find, lookup] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const start = now - days * day;
  const counts = days === 7 ? 28 : 24;
  const slice = (now - start) / counts;
  const words = query.toLowerCase().trim().split(/\s+/);
  const pool = (tab === "Saved" ? saved : all).filter(
    (r) =>
      (tab === "Saved" || r.time >= start) &&
      (tab !== "Watchlist" || watch.some((c) => belongs(r, c))) &&
      (!country || belongs(r, country)) &&
      words.every((word) =>
        [
          r.title,
          r.kind,
          r.source,
          r.location,
          r.metric,
          countryName(r.country),
          r.country,
          r.countries?.map(countryName).join(" "),
          r.links?.map((l) => l.source).join(" "),
        ]
          .join(" ")
          .toLowerCase()
          .includes(word),
      ),
  );
  const filtered = pool.filter((r) => !kind || kind === r.kind);
  const slot = (r: Signal) =>
    Math.max(0, Math.min(counts - 1, Math.floor((r.time - start) / slice)));
  const shown = filtered.filter((r) => bin === undefined || slot(r) === bin);
  const bars = Array.from(
    { length: counts },
    (_, i) => filtered.filter((r) => slot(r) === i).length,
  );
  const max = Math.max(1, ...bars);
  const empty = tab === "Watchlist" && !watch.length;
  function reset() {
    select(undefined);
    category("");
    search("");
    selectBin(undefined);
    setCountry("");
    aim(undefined);
    range(7);
    listRef.current?.scrollTo(0, 0);
  }
  function go(t: Tab) {
    reset();
    switchTab(t);
  }
  function choose(c: string) {
    if (c && tab === "Watchlist" && !watch.includes(c)) switchTab("Monitor");
    reset();
    setCountry(c);
    const p = centers.get(c);
    if (p) aim({ point: p, zoom: 3 });
  }
  function toggle(c: string) {
    follow(watch.includes(c) ? watch.filter((a) => a !== c) : [c, ...watch]);
  }
  function open(r: Signal) {
    select(r);
    const p = position(r);
    aim(p ? { point: p, zoom: r.kind === "Internet" ? 3 : 4 } : undefined);
    listRef.current?.scrollTo(0, 0);
  }
  function close() {
    select(undefined);
    const p = centers.get(country);
    aim(p ? { point: p, zoom: 3 } : undefined);
  }
  function bookmark(r: Signal) {
    save(
      saved.some((x) => x.id === r.id)
        ? saved.filter((x) => x.id !== r.id)
        : [r, ...saved].slice(0, 200),
    );
  }
  function markForBrief(r: Signal) {
    pickReports((old) =>
      old.some((x) => x.id === r.id)
        ? old.filter((x) => x.id !== r.id)
        : old.length < 8
          ? [...old, r]
          : old,
    );
  }
  function summary() {
    const related = selected
      ? [
          selected,
          ...shown.filter(
            (e) =>
              e.id !== selected.id &&
              selected.country &&
              belongs(e, selected.country),
          ),
        ]
      : shown;
    collect((picked.length ? picked : related).slice(0, 8));
    stamp(Date.now());
    show("brief");
  }
  const related = selected
    ? all
        .filter(
          (e) =>
            e.id !== selected.id &&
            ((selected.point &&
              e.point &&
              distance(selected.point, e.point) < 400) ||
              (selected.country && belongs(e, selected.country))),
        )
        .slice(0, 5)
    : [];
  const unavailable = sources.filter(
    (s) => feeds[s].error || !feeds[s].checked,
  );
  const tabs = [
    ["Monitor", Globe2],
    ["Watchlist", Eye],
    ["Saved", Bookmark],
  ] as const;

  const enabled = !!picked.length || !!selected || !!shown.length;
  const feedTitle =
    tab === "Monitor"
      ? "Event feed"
      : tab === "Watchlist"
        ? "Watchlist"
        : "Saved reports";
  const card = (r: Signal) => {
    const Icon = icons[r.kind],
      active = saved.some((s) => s.id === r.id);
    return (
      <div className="eventRow" key={r.id}>
        <button className="rowOpen" onClick={() => open(r)}>
          <span className="badgeIcon" style={{ color: colors[r.kind] }}>
            <Icon />
          </span>
          <span className="rowBody">
            <span className="rubric">
              <span style={{ color: colors[r.kind] }}>
                {r.kind === "Internet" ? "Connectivity" : r.kind}
              </span>{" "}
              <time title={fmt(r.time)}>{since(r.time, now)}</time>
            </span>
            <b>{name(r)}</b>
            <span className="meta">
              {r.metric.replace(" detected interval", " interval")} <i />{" "}
              {[r.source, ...(r.links?.map((l) => l.source) || [])].join(" + ")}
              {feeds[r.source].error ? " · Stale" : ""}
            </span>
          </span>
        </button>
        <button
          className={
            "pickBrief " + (picked.some((x) => x.id === r.id) ? "active" : "")
          }
          aria-label={
            picked.some((x) => x.id === r.id)
              ? "Remove from brief"
              : "Add to brief"
          }
          disabled={picked.length === 8 && !picked.some((x) => x.id === r.id)}
          onClick={() => markForBrief(r)}
        >
          {picked.some((x) => x.id === r.id) ? <Check /> : <Plus />}
        </button>
        <button
          className={"saveMark " + (active ? "active" : "")}
          title={active ? "Remove saved report" : "Save report"}
          aria-label={active ? "Remove saved report" : "Save report"}
          onClick={() => bookmark(r)}
        >
          <Bookmark fill={active ? "currentColor" : "none"} />
        </button>
      </div>
    );
  };
  return (
    <div className="world">
      <header>
        <div className="wordmark">
          <img src="./mark.svg" alt="" />
          CityPulse
        </div>
        <nav>
          {tabs.map(([t, Icon]) => (
            <button key={t} aria-pressed={tab === t} onClick={() => go(t)}>
              <Icon />
              {t}
              {t === "Saved" && saved.length > 0 && (
                <small>{saved.length}</small>
              )}
            </button>
          ))}
          <a href="?view=affairs">
            <Newspaper />
            World affairs
          </a>
          <a href="?area=london">
            <Route />
            City routes
          </a>
        </nav>
        <div className="actions">
          <button
            className="help"
            aria-label="Open guide"
            onClick={() => show("guide")}
          >
            <CircleHelp /> <span>Guide</span>
          </button>
          <button className="whiteBtn" disabled={!enabled} onClick={summary}>
            <FileText />
            Create brief{picked.length ? " · " + picked.length : ""}
          </button>
        </div>
      </header>
      {picked.length > 0 && (
        <div className="selectionBar">
          <span>{picked.length} of 8 reports selected</span>
          <button onClick={summary}>Review brief</button>
          <button onClick={() => pickReports([])}>Clear selection</button>
        </div>
      )}
      <main>
        <section className="board">
          <div className="boardHeading">
            <div>
              <h1>
                {country
                  ? countryName(country)
                  : tab === "Watchlist"
                    ? "Watched countries"
                    : tab === "Saved"
                      ? "Saved reports"
                      : "World monitor"}
              </h1>
              <button className="sourceBtn" onClick={() => show("sources")}>
                <i className={busy ? "checking" : ok < 5 ? "partial" : ""} />
                {busy
                  ? "Updating feeds"
                  : ok === 5
                    ? "5 feeds online"
                    : ok + " of 5 feeds online"}
                <span>·</span>
                {fmt(now).slice(11)} <ChevronDown />
              </button>
            </div>
            {tab !== "Saved" && (
              <div className="range">
                {[1, 3, 7].map((n) => (
                  <button
                    key={n}
                    aria-pressed={days === n}
                    onClick={() => {
                      range(n);
                      selectBin(undefined);
                      close();
                    }}
                  >
                    {n === 1 ? "24h" : n === 3 ? "72h" : "7d"}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="filters">
            <button
              className={!kind ? "current" : ""}
              onClick={() => {
                category("");
                close();
              }}
            >
              All <em>{pool.length}</em>
            </button>
            {kinds.map((k) => {
              const n = pool.filter((r) => r.kind === k).length;
              return n > 0 || kind === k ? (
                <button
                  key={k}
                  className={kind === k ? "current" : ""}
                  onClick={() => {
                    category(kind === k ? "" : k);
                    close();
                  }}
                >
                  <i style={{ background: colors[k] }} />
                  {k} <em>{n}</em>
                </button>
              ) : null;
            })}
          </div>
          <AtlasMap
            rows={shown}
            selected={selected}
            watch={watch}
            country={country}
            open={open}
            focus={focus}
            filter={choose}
          />
          {country && (
            <div className="countryBar">
              <button onClick={() => toggle(country)}>
                {watch.includes(country) ? <Check /> : <Plus />}
                {watch.includes(country) ? "Watching" : "Watch"}{" "}
                {countryName(country)}
              </button>
              <button aria-label="Clear country" onClick={() => choose("")}>
                <X />
              </button>
            </div>
          )}
          {tab !== "Saved" && (
            <div className="timeline">
              <div className="flexRow">
                <b>
                  {bin === undefined
                    ? "Report activity"
                    : fmt(start + bin * slice) +
                      " – " +
                      fmt(start + (bin + 1) * slice)}
                </b>
                <button
                  disabled={bin === undefined}
                  onClick={() => {
                    selectBin(undefined);
                    close();
                  }}
                >
                  {bin !== undefined
                    ? "Clear time filter ×"
                    : (days === 7
                        ? "6-hour"
                        : days === 3
                          ? "3-hour"
                          : "Hourly") + " intervals"}
                </button>
              </div>
              <div className="bars">
                {bars.map((n, i) => (
                  <button
                    key={i}
                    title={fmt(start + slice * i) + " · " + n + " reports"}
                    aria-pressed={i === bin}
                    aria-label={fmt(start + slice * i) + " · " + n + " reports"}
                    onClick={() => {
                      selectBin(i === bin ? undefined : i);
                      close();
                    }}
                  >
                    <i style={{ height: Math.max(3, (100 * n) / max) + "%" }} />
                  </button>
                ))}
              </div>
              <div className="times">
                {[0, 0.25, 0.5, 0.75, 1].map((x) => (
                  <span key={x}>
                    {x === 1
                      ? "Now"
                      : days === 1
                        ? fmt(start + x * day).slice(11, 16)
                        : new Date(start + x * days * day).toLocaleDateString(
                            "en-GB",
                            { month: "short", day: "numeric", timeZone: "UTC" },
                          )}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
        <aside>
          <div className="railTop">
            <div className="flexRow">
              {selected ? (
                <button className="back" onClick={close}>
                  <ArrowLeft />
                  Back to {feedTitle.toLowerCase()}
                </button>
              ) : (
                <h2>
                  {feedTitle} <em>{shown.length}</em>
                </h2>
              )}
              <div className="railTools">
                {tab === "Watchlist" && (
                  <button
                    className="edgeBtn"
                    onClick={() => {
                      lookup("");
                      show("watch");
                    }}
                  >
                    Manage
                  </button>
                )}
                <button
                  title="Refresh feeds"
                  aria-label="Refresh feeds"
                  disabled={busy}
                  className="iconBtn"
                  onClick={refresh}
                >
                  <RefreshCw className={busy ? "spin" : ""} />
                </button>
              </div>
            </div>
            {!selected && (
              <label className="search">
                <Search />
                <input
                  type="search"
                  aria-label="Filter reports"
                  placeholder="Search places, events or sources"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    selectBin(undefined);
                    listRef.current?.scrollTo(0, 0);
                  }}
                />
              </label>
            )}
            {!selected && tab === "Watchlist" && !empty && (
              <div className="watchTags">
                {watch.map((c) => (
                  <button
                    key={c}
                    aria-pressed={c === country}
                    onClick={() => choose(c === country ? "" : c)}
                  >
                    {countryName(c)}
                  </button>
                ))}
              </div>
            )}
            {(warn || failed) && (
              <p className="warning">
                Browser storage unavailable. Changes last only for this session.
              </p>
            )}
          </div>
          <div className="eventList" ref={listRef}>
            {selected ? (
              <div className="detail">
                <span
                  className="kicker"
                  style={{ color: colors[selected.kind] }}
                >
                  {selected.kind} / {selected.source}
                </span>
                <h2>{name(selected)}</h2>
                <time>
                  {selected.kind === "Internet"
                    ? "Detection started · "
                    : selected.source === "GDACS"
                      ? "Updated · "
                      : ""}
                  {fmt(selected.time)}
                </time>
                <div className="reading">
                  <strong>{selected.metric}</strong>
                  <p>{selected.detail}</p>
                  {selected.point ? (
                    <small>
                      <MapPin />
                      {selected.point[1].toFixed(3)}°,{" "}
                      {selected.point[0].toFixed(3)}°
                    </small>
                  ) : (
                    <small>
                      Country-level reading · representative map point
                    </small>
                  )}
                </div>
                <div className="detailBtns">
                  <button
                    className="edgeBtn"
                    onClick={() => bookmark(selected)}
                  >
                    <Bookmark />
                    {saved.some((s) => s.id === selected.id)
                      ? "Unsave"
                      : "Save report"}
                  </button>
                  {selected.country && centers.has(selected.country) && (
                    <button
                      className="edgeBtn"
                      onClick={() => toggle(selected.country!)}
                    >
                      <Eye />
                      {watch.includes(selected.country)
                        ? "Unwatch"
                        : "Watch"}{" "}
                      {countryName(selected.country)}
                    </button>
                  )}
                </div>
                <h3>Original sources</h3>
                <Evidence r={selected} />
                {selected.links?.length && (
                  <p className="small">
                    Likely match across catalogues based on location and time.
                    Check both reports for differences.
                  </p>
                )}
                {selected.kind !== "Internet" && selected.point && (
                  <a
                    className="link"
                    rel="noreferrer"
                    target="_blank"
                    href={
                      "https://www.openstreetmap.org/?mlat=" +
                      selected.point[1] +
                      "&mlon=" +
                      selected.point[0] +
                      "#map=9/" +
                      selected.point[1] +
                      "/" +
                      selected.point[0]
                    }
                  >
                    Inspect location on OpenStreetMap <ArrowUpRight />
                  </a>
                )}
                {related.length > 0 && (
                  <>
                    <h3>In the same country or within 400 km</h3>
                    <p className="small">Nearby events may be unrelated.</p>
                    {related.map(card)}
                  </>
                )}
              </div>
            ) : empty ? (
              <div className="empty">
                <Eye />
                <h3>Follow a country</h3>
                <p>
                  Keep reports for places you care about together. Watchlists
                  stay in this browser.
                </p>
                <button
                  className="whiteBtn"
                  onClick={() => {
                    lookup("");
                    show("watch");
                  }}
                >
                  Choose countries
                </button>
              </div>
            ) : shown.length ? (
              shown.map(card)
            ) : (
              <div className="empty">
                <Radio />
                <h3>
                  {busy
                    ? "Checking public feeds…"
                    : tab === "Saved" && !saved.length
                      ? "No saved reports"
                      : !ok
                        ? "Feeds unavailable"
                        : "No matching reports"}
                </h3>
                <p>
                  {tab === "Saved" && !saved.length
                    ? "Bookmark a report to keep a local copy."
                    : busy
                      ? "Reports will appear as each feed responds."
                      : "Coverage varies by source. An empty list does not establish that the area is safe."}
                </p>
                {!busy && (
                  <button
                    className="edgeBtn"
                    onClick={() => (!ok ? refresh() : go("Monitor"))}
                  >
                    {!ok ? "Retry" : "Show all reports"}
                  </button>
                )}
              </div>
            )}
          </div>
          <button className="sourceFooter" onClick={() => show("sources")}>
            <Radio />
            {!busy && ok < 5 ? "Check feed availability" : "Sources & coverage"}
            <ChevronRight />
          </button>
        </aside>
      </main>
      {dialog && (
        <Dialog
          title={
            {
              brief: "Situation brief",
              guide: "Using CityPulse",
              sources: "Sources & coverage",
              watch: "Choose countries",
            }[dialog]
          }
          close={() => show(null)}
        >
          {dialog === "watch" && (
            <>
              <p>
                Watch reports for selected countries. Unassigned offshore events
                may only appear on the world map.
              </p>
              <label className="search">
                <Search />
                <input
                  autoFocus
                  placeholder="Search countries"
                  value={find}
                  onChange={(e) => lookup(e.target.value)}
                />
              </label>
              <div className="countryOptions">
                {lands
                  .filter(
                    (l) =>
                      l.name.toLowerCase().includes(find.toLowerCase()) ||
                      l.code === find.toUpperCase(),
                  )
                  .map((l) => (
                    <button
                      key={l.code}
                      aria-pressed={watch.includes(l.code)}
                      onClick={() => toggle(l.code)}
                    >
                      {l.name}
                      {watch.includes(l.code) ? <Check /> : <Plus />}
                    </button>
                  ))}
              </div>
              <button
                className="whiteBtn"
                onClick={() => {
                  go("Watchlist");
                  show(null);
                }}
              >
                Done · {watch.length} selected
              </button>
            </>
          )}
          {dialog === "brief" && (
            <Brief items={brief} now={created} stale={unavailable} />
          )}
          {dialog === "sources" && (
            <>
              <p>
                Checks every five minutes while open. Report timestamps come
                from the feeds. If a request fails, previously loaded records
                may remain visible and are marked stale.
              </p>
              {sources.map((s) => (
                <div className="feedLine" key={s}>
                  <div className="flexRow">
                    <b>{s}</b>
                    <small>
                      {feeds[s].busy
                        ? "Checking…"
                        : feeds[s].error
                          ? "Unavailable"
                          : feeds[s].items.length + " records"}
                    </small>
                  </div>
                  <p>{providers[s]}</p>
                  {!!feeds[s].checked && (
                    <small>Last success · {fmt(feeds[s].checked)}</small>
                  )}
                </div>
              ))}
              <p>
                USGS and EMSC matches within 60 seconds and half a degree are
                grouped. GDACS times indicate updates. EONET shows the last
                observation. Other reports can refer to the same event.
              </p>
              <p>
                IODA shows each country’s latest detection of at least 15
                minutes starting in the past week. To reduce false positives,
                detections from the same instrument starting in ten or more
                countries during one five-minute interval are omitted. This can
                hide widespread events. Markers show country centres. A
                detection is not confirmation of a national outage.
              </p>
              <p>
                Country matching uses Natural Earth boundaries and place names
                where available. Border and offshore assignments can be
                incomplete. Use official alerts for safety decisions.
              </p>
              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href="./THIRD_PARTY.txt"
              >
                Software licenses <ArrowUpRight />
              </a>
            </>
          )}
          {dialog === "guide" && (
            <>
              <h3>1 · Find a place</h3>
              <p>
                Click a country or search the event feed. Choose a category or
                time range to narrow results. Drag to pan, zoom with + and −,
                and use the corners icon to reset the map.
              </p>
              <h3>2 · Verify the event</h3>
              <p>
                Open a marker or row for the observation time, evidence and
                nearby reports. Check the original sources before sharing.
                Internet signals cover entire countries.
              </p>
              <h3>3 · Follow changes</h3>
              <p>
                Open Watchlist to choose countries. A bookmark saves a copy of a
                report in your browser. The monitor refreshes every five minutes
                while open.
              </p>
              <h3>4 · Create a brief</h3>
              <p>
                Export up to eight reports from the filtered list. For your own
                selection, bookmark them and create a brief from Saved. An open
                report starts a brief with that event and others in its country.
              </p>
              <button className="edgeBtn" onClick={() => show("sources")}>
                Check sources <ChevronRight />
              </button>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<World />);
