import { createRoot } from "react-dom/client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Globe2,
  Newspaper,
  RefreshCw,
  Search,
  Ship,
  TrendingUp,
  Bookmark,
  X,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "../world/world.css";
import "./affairs.css";
import PassageMap from "./PassageMap";
import type { FeedResult, Market, NewsItem, Passage } from "./types";

type NewsFeed = FeedResult<NewsItem[]> & { source: string };
type View = "Overview" | "World news" | "Trade routes" | "Markets";
const views: [View, typeof Globe2][] = [
  ["Overview", Globe2],
  ["World news", Newspaper],
  ["Trade routes", Ship],
  ["Markets", BarChart3],
];
const clock = (t: number) =>
  t
    ? new Date(t).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      }) + " UTC"
    : "Unavailable";
const number = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const pct = (n: number | null) =>
  n === null ? "—" : (n > 0 ? "+" : "") + n.toFixed(1) + "%";
const relative = (t: number) => {
  const m = Math.max(0, Math.floor((Date.now() - t) / 60000));
  return m < 60
    ? m + "m ago"
    : m < 1440
      ? Math.floor(m / 60) + "h ago"
      : Math.floor(m / 1440) + "d ago";
};
function Spark({
  values,
  positive = false,
}: {
  values: number[];
  positive?: boolean;
}) {
  if (values.length < 2) return <span className="sparkEmpty">No history</span>;
  const lo = Math.min(...values),
    hi = Math.max(...values),
    span = hi - lo || 1;
  const points = values
    .map(
      (v, i) =>
        ((i / (values.length - 1)) * 116 + 2).toFixed(1) +
        "," +
        (30 - ((v - lo) / span) * 26).toFixed(1),
    )
    .join(" ");
  return (
    <svg
      className={"spark " + (positive ? "up" : "down")}
      viewBox="0 0 120 34"
      aria-label="Recent trend"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
function Affairs() {
  const [view, setView] = useState<View>("Overview"),
    [filter, setFilter] = useState("All"),
    [query, setQuery] = useState("");
  const [news, setNews] = useState<NewsFeed[]>([]),
    [trade, setTrade] = useState<FeedResult<Passage[]> | null>(null),
    [markets, setMarkets] = useState<FeedResult<Market[]> | null>(null);
  const [busy, setBusy] = useState(false),
    [errors, setErrors] = useState<string[]>([]),
    [route, setRoute] = useState("");
  const [saved, setSaved] = useState<NewsItem[]>(() => {
    try {
      const value = JSON.parse(
        localStorage.getItem("cp-news-bookmarks") || "[]",
      );
      return Array.isArray(value)
        ? value.filter(
            (n) =>
              n &&
              typeof n.id === "string" &&
              typeof n.title === "string" &&
              /^https:\/\//.test(n.url) &&
              Number.isFinite(n.time),
          )
        : [];
    } catch {
      return [];
    }
  });
  const refresh = useCallback(async () => {
    setBusy(true);
    setErrors([]);
    await Promise.all(
      (["news", "trade", "markets"] as const).map(async (key) => {
        try {
          const r = await fetch("/api/affairs/" + key, {
            signal: AbortSignal.timeout(80000),
          });
          if (!r.ok) throw Error("Unavailable");
          const data = await r.json();
          if (key === "news") {
            if (!Array.isArray(data)) throw Error("Invalid");
            setNews(data);
          } else if (key === "trade") setTrade(data);
          else setMarkets(data);
        } catch {
          setErrors((e) => [...e, key]);
        }
      }),
    );
    setBusy(false);
  }, []);
  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 300000);
    return () => clearInterval(id);
  }, [refresh]);
  const items = useMemo(() => {
    const seen = new Set<string>();
    return news
      .flatMap((s) => s.data)
      .sort((a, b) => b.time - a.time)
      .filter((n) => {
        const key = n.title.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [news]);
  const filtered = (filter === "Saved" ? saved : items).filter(
    (n) =>
      (filter === "All" ||
        (filter === "Conflict" && n.conflict) ||
        (filter === "Trade" && n.trade) ||
        filter === "Saved") &&
      (n.title + " " + n.source).toLowerCase().includes(query.toLowerCase()),
  );
  const toggle = (item: NewsItem) =>
    setSaved((old) => {
      const next = old.some((x) => x.id === item.id)
        ? old.filter((x) => x.id !== item.id)
        : [item, ...old].slice(0, 200);
      try {
        localStorage.setItem("cp-news-bookmarks", JSON.stringify(next));
      } catch {
        /* Storage can be disabled. */
      }
      return next;
    });
  useEffect(() => {
    if (!route) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRoute("");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [route]);
  const routes = trade?.data || [],
    quotes = markets?.data || [];
  const featured = [
    "S&P 500",
    "Nasdaq Composite",
    "WTI crude futures",
    "Gold futures",
  ].flatMap((n) => quotes.filter((q) => q.name === n));
  const sourceProblems = [
    ...errors,
    ...news.filter((s) => s.stale).map((s) => s.source),
    ...(trade?.stale ? ["PortWatch"] : []),
    ...(markets?.stale ? ["Markets"] : []),
  ];
  const newsList = (limit: number) => (
    <div className="newsList">
      {filtered.slice(0, limit).map((n) => (
        <article className="headline" key={n.id}>
          <div className="newsMeta">
            <span>{n.source}</span>
            <time title={clock(n.time)}>{relative(n.time)}</time>
            {n.conflict && <em>Conflict</em>}
            {n.trade && <em>Trade</em>}
          </div>
          <div className="headlineBody">
            <a href={n.url} target="_blank" rel="noreferrer">
              {n.title} <ArrowUpRight />
            </a>
            <button
              className={saved.some((x) => x.id === n.id) ? "marked" : ""}
              aria-label={
                saved.some((x) => x.id === n.id)
                  ? "Remove saved story"
                  : "Save story"
              }
              onClick={() => toggle(n)}
            >
              <Bookmark
                fill={
                  saved.some((x) => x.id === n.id) ? "currentColor" : "none"
                }
              />
            </button>
          </div>
        </article>
      ))}
      {!filtered.length && (
        <p className="emptyMsg">
          {busy ? "Loading headlines…" : "No matching headlines."}
        </p>
      )}
    </div>
  );
  const passageCard = (p: Passage) => (
    <button className="passageCard" key={p.id} onClick={() => setRoute(p.id)}>
      <span>
        <b>{p.name}</b>
        <small>{p.date} · daily estimate</small>
      </span>
      <span className="passageNum">
        <b>{number(p.ships)}</b>
        <small
          className={
            p.change !== null && p.change >= 0 ? "positive" : "negative"
          }
        >
          {pct(p.change)} vs median
        </small>
      </span>
      <Spark
        values={p.history.map((h) => h.ships)}
        positive={p.change !== null && p.change >= 0}
      />
    </button>
  );
  return (
    <div className="affairs">
      <header>
        <a className="wordmark" href="./">
          <img src="./mark.svg" alt="" />
          CityPulse
        </a>
        <nav>
          {views.map(([v, Icon]) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => {
                setView(v);
                setRoute("");
              }}
            >
              <Icon />
              {v}
            </button>
          ))}
        </nav>
        <a className="backWorld" href="./">
          <ArrowLeft /> World map
        </a>
      </header>
      <main className="affairsMain">
        <div className="affairsTitle">
          <div>
            <div className="eyebrow">
              <i /> GLOBAL INTELLIGENCE
            </div>
            <h1>{view === "Overview" ? "World affairs" : view}</h1>
            <p>Public reporting, shipping activity and market snapshots.</p>
          </div>
          <button
            className="edgeBtn"
            disabled={busy}
            onClick={() => void refresh()}
          >
            <RefreshCw className={busy ? "spin" : ""} />
            {busy ? "Updating" : "Refresh"}
          </button>
        </div>
        {errors.length === 3 && (
          <div className="feedNotice">
            World affairs requires the CityPulse local server. Start it with{" "}
            <code>npm run dev</code> and open the printed address.
          </div>
        )}
        {sourceProblems.length > 0 && (
          <div className="feedNotice">
            Unavailable or cached · {[...new Set(sourceProblems)].join(", ")}.
            Check source dates before using data.
          </div>
        )}
        {(view === "Overview" || view === "Markets") && (
          <section className="marketStrip">
            {featured.map((q) => (
              <button key={q.symbol} onClick={() => setView("Markets")}>
                <span>{q.name}</span>
                <b>{number(q.price)}</b>
                <small
                  className={
                    q.change !== null && q.change >= 0 ? "positive" : "negative"
                  }
                >
                  {pct(q.change)}
                </small>
              </button>
            ))}
            {!featured.length && (
              <p className="emptyMsg">
                {busy
                  ? "Loading market snapshots…"
                  : "Market quotes unavailable."}
              </p>
            )}
          </section>
        )}
        {(view === "Overview" || view === "World news") && (
          <div className={view === "Overview" ? "affairsGrid" : ""}>
            <section className="affairsPanel">
              <div className="panelHead">
                <div>
                  <div className="eyebrow">REPORTING</div>
                  <h2>World news</h2>
                </div>
                {view === "Overview" && (
                  <button onClick={() => setView("World news")}>
                    View all <ArrowUpRight />
                  </button>
                )}
              </div>
              <div className="newsControls">
                <div className="newsFilters">
                  {["All", "Conflict", "Trade", "Saved"].map((f) => (
                    <button
                      key={f}
                      aria-pressed={filter === f}
                      onClick={() => setFilter(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <label>
                  <Search />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search headlines"
                    aria-label="Search headlines"
                  />
                </label>
              </div>
              {newsList(view === "Overview" ? 8 : 100)}
              <p className="panelFoot">
                Topic tags are keyword matches. Open the publisher’s report to
                verify context.
              </p>
            </section>
            {view === "Overview" && (
              <section className="affairsPanel">
                <div className="panelHead">
                  <div>
                    <div className="eyebrow">MARITIME TRADE</div>
                    <h2>Trade routes</h2>
                  </div>
                  <button onClick={() => setView("Trade routes")}>
                    View all <ArrowUpRight />
                  </button>
                </div>
                {routes
                  .slice()
                  .sort(
                    (a, b) =>
                      Number(a.id.replace("chokepoint", "")) -
                      Number(b.id.replace("chokepoint", "")),
                  )
                  .slice(0, 6)
                  .map(passageCard)}
                {!routes.length && (
                  <p className="emptyMsg">
                    {busy ? "Loading PortWatch…" : "PortWatch unavailable."}
                  </p>
                )}
                <p className="panelFoot">
                  IMF PortWatch · UN Global Platform / Kpler. Daily estimates,
                  published with a lag.
                </p>
              </section>
            )}
          </div>
        )}
        {view === "Trade routes" && (
          <section className="affairsPanel">
            <div className="panelHead">
              <div>
                <div className="eyebrow">IMF PORTWATCH</div>
                <h2>Maritime passages</h2>
              </div>
              <Ship />
            </div>
            <p className="panelFoot">
              Daily vessel transit counts compared with the median of up to 30
              prior observations. Counts are estimates and may be revised.
            </p>
            <PassageMap routes={routes} open={setRoute} />
            <div className="passageGrid">
              {routes
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map(passageCard)}
            </div>
            {!routes.length && (
              <p className="emptyMsg">PortWatch unavailable.</p>
            )}
            <p className="panelFoot">
              Sources: UN Global Platform, Kpler and IMF PortWatch.{" "}
              <a
                href="https://portwatch.imf.org/"
                target="_blank"
                rel="noreferrer"
              >
                Open PortWatch ↗
              </a>
            </p>
          </section>
        )}
        {view === "Markets" && (
          <section className="affairsPanel">
            <div className="panelHead">
              <div>
                <div className="eyebrow">MARKET SNAPSHOTS</div>
                <h2>Indices and instruments</h2>
              </div>
              <TrendingUp />
            </div>
            <div className="marketTable">
              <div className="marketRow tableHead">
                <span>Instrument</span>
                <span>Price</span>
                <span>Change</span>
                <span>5-day trend</span>
                <span>As of</span>
              </div>
              {quotes.map((q) => (
                <div className="marketRow" key={q.symbol}>
                  <a href={q.url} target="_blank" rel="noreferrer">
                    <b>{q.name} ↗</b>
                    <small>
                      {q.symbol} · {q.group}
                    </small>
                  </a>
                  <span>
                    {number(q.price)} {q.currency}
                  </span>
                  <span
                    className={
                      q.change !== null && q.change >= 0
                        ? "positive"
                        : "negative"
                    }
                  >
                    {pct(q.change)}
                  </span>
                  <Spark
                    values={q.history}
                    positive={q.change !== null && q.change >= 0}
                  />
                  <small>{clock(q.time)}</small>
                </div>
              ))}
            </div>
            {!quotes.length && (
              <p className="emptyMsg">
                {busy ? "Loading quotes…" : "Quotes unavailable."}
              </p>
            )}
            <p className="panelFoot">
              Yahoo Finance chart data · Quotes may be delayed. Change is
              measured against the preceding daily close where available. For
              research only.
            </p>
          </section>
        )}
        <footer>
          CityPulse · Public-source monitoring{" "}
          <span>Sources and timestamps shown per item</span>
        </footer>
      </main>
      {route &&
        (() => {
          const p = routes.find((r) => r.id === route);
          return p ? (
            <div className="routeOverlay" onClick={() => setRoute("")}>
              <section
                role="dialog"
                aria-modal="true"
                aria-label={p.name}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  className="closeRoute"
                  aria-label="Close passage"
                  onClick={() => setRoute("")}
                >
                  <X />
                </button>
                <div className="eyebrow">PASSAGE DETAIL</div>
                <h2>{p.name}</h2>
                <p>
                  {number(p.ships)} transits · {p.date}
                </p>
                <Spark
                  values={p.history.map((h) => h.ships)}
                  positive={p.change !== null && p.change >= 0}
                />
                <p>
                  Prior median:{" "}
                  {p.baseline === null
                    ? "Insufficient data"
                    : number(p.baseline)}{" "}
                  · {pct(p.change)} change
                </p>
                <div className="historyRows">
                  {p.history
                    .slice()
                    .reverse()
                    .slice(0, 10)
                    .map((h) => (
                      <div key={h.date}>
                        <span>{h.date}</span>
                        <b>{h.ships} transits</b>
                      </div>
                    ))}
                </div>
                <a
                  href="https://portwatch.imf.org/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open IMF PortWatch ↗
                </a>
              </section>
            </div>
          ) : null;
        })()}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Affairs />);
