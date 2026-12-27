import { useEffect, useRef, useState, useMemo } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  GitCompareArrows,
  Hospital,
  LoaderCircle,
  Radio,
  Route,
  SquareTerminal,
  X,
} from "lucide-react";
import {
  type City,
  type Plan,
  type Incident,
  road,
  duration,
  analyze,
} from "./model";
import {
  delta,
  formatTrip,
  inspect,
  resolve,
  samePlan,
  type Feed,
  type Result,
} from "./analysis";
import { hospitalImpact } from "./insights";
import { type Intent } from "./intent";
import type { View } from "./MapView";
const defaults: Intent = {
  action: "route",
  start: "",
  end: "",
  base: "current",
  close: [],
  reopen: [],
  radius: 250,
};
const presets = [
  {
    label: "Compare bridges",
    text: "Close Westminster, Lambeth and Waterloo bridges one at a time, starting with clear roads.",
    icon: GitCompareArrows,
    intent: {
      ...defaults,
      action: "compare",
      base: "clear",
      close: ["Westminster Bridge", "Lambeth Bridge", "Waterloo Bridge"],
    } as Intent,
  },
  {
    label: "Hospital impact",
    text: "Which hospitals take longer to reach from A?",
    icon: Hospital,
    intent: { ...defaults, action: "access" } as Intent,
  },
  {
    label: "Nearby reports",
    text: "Which TfL reports are within 500 m of this route?",
    icon: Radio,
    intent: { ...defaults, action: "reports", radius: 500 } as Intent,
  },
];
type Answer = {
  result: Result;
  index: number;
  question: string;
  source: string;
};
export function useAnalyst(
  city: City,
  plan: Plan,
  open: () => void,
  focus: (v: View) => void,
) {
  const [answer, set] = useState<Answer>(),
    [question, write] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [available, configure] = useState<boolean | null>(null);
  const current = useRef<AbortController | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const draft = answer?.result.plans[answer.index]?.plan ?? answer?.result.plan;
  function reset() {
    current.current?.abort();
    current.current = null;
    wait(false);
    fail("");
    set(undefined);
  }
  useEffect(() => {
    if(city.streets.bounds[0]>20)return;
    const ctrl = new AbortController();
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) ||
      import.meta.env.MODE === "static"
    )
      configure(false);
    else
      fetch("/api/analyst", {
        headers: { "X-WorldSignal": "1" },
        signal: ctrl.signal,
      })
        .then((x) => x.json())
        .then((x) => configure(!!x.configured))
        .catch(() => configure(false));
    const key = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        open();
        setTimeout(() => field.current?.focus(), 50);
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      ctrl.abort();
      current.current?.abort();
      window.removeEventListener("keydown", key);
    };
  }, []);
  async function ask(text: string, local?: Intent) {
    const q = text.trim();
    if (!q || busy) return;
    const context = draft ?? plan;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    open();
    fail("");
    wait(true);
    try {
      let intent = local;
      if (!intent) {
        const response = await fetch("/api/analyst", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-WorldSignal": "1" },
          signal: controller.signal,
          body: JSON.stringify({
            question: q,
            start: context.start.name,
            end: context.end.name,
            closures: context.cuts.map((c) => road(city, c.edge)),
          }),
        });
        if (!response.headers.get("content-type")?.includes("application/json"))
          throw Error(
            "The local server needs to be restarted to use the analyst.",
          );
        const data = await response.json();
        if (!response.ok)
          throw Error(data.error || "Could not interpret this question.");
        intent = data.intent;
        configure(true);
      }
      if (controller.signal.aborted) return;
      const result = resolve(city, context, intent!);
      set({
        result,
        index: 0,
        question: q,
        source: local ? "Local tool" : "NVIDIA NIM",
      });
      write("");
      focus({});
    } catch (e) {
      if (!controller.signal.aborted)
        fail(
          e instanceof Error ? e.message : "Unable to reach the local analyst.",
        );
    } finally {
      if (current.current === controller) {
        current.current = null;
        wait(false);
      }
    }
  }
  function inspectSite(name: string, node: number) {
    if (!answer || !draft || busy || draft.start.node === node) return;
    const plan = { ...draft, end: { name, node } };
    const result = {
      ...answer.result,
      intent: { ...answer.result.intent, action: "route" as const },
      plans: [],
      plan,
    };
    set({
      result,
      index: 0,
      source: "Local tool",
      question: "Show the route to " + name,
    });
    open();
    focus({});
  }
  const choose = (index: number) => {
    if (answer) {
      set({ ...answer, index });
      focus({});
    }
  };
  return {
    inspectSite,
    answer,
    draft,
    question,
    write,
    error,
    busy,
    available,
    field,
    ask,
    reset,
    choose,
    stop: () => current.current?.abort(),
  };
}
type Analyst = ReturnType<typeof useAnalyst>;
export function Command({ a, show }: { a: Analyst; show: () => void }) {
  return (
    <div className="commandWrap">
      {a.available && (
        <form
          className="command"
          onSubmit={(e) => {
            e.preventDefault();
            a.ask(a.question);
          }}
        >
          <button
            type="button"
            title="Analyst tools and examples"
            className="terminal"
            onClick={show}
          >
            <SquareTerminal /> <span>Analyst</span>
          </button>
          <input
            ref={a.field}
            maxLength={600}
            disabled={a.busy}
            aria-label="Ask WorldSignal"
            value={a.question}
            onChange={(e) => a.write(e.target.value)}
            placeholder={
              a.busy
                ? "Interpreting request…"
                : a.draft
                  ? "Ask about this preview…"
                  : "Ask about routes, closures or nearby incidents…"
            }
          />
          {!a.question && !a.busy && <kbd>Ctrl K</kbd>}
          <button
            className="send"
            type={a.busy ? "button" : "submit"}
            key={String(a.busy)}
            onClick={a.busy ? a.stop : undefined}
            title={a.busy ? "Stop" : "Run analysis"}
            aria-label={a.busy ? "Stop" : "Run analysis"}
            disabled={!a.busy && !a.question.trim()}
          >
            {a.busy ? <X /> : <ArrowUp />}
          </button>
        </form>
      )}
      <div className="shortcuts">
        {a.answer &&
          presets.map((p) => (
            <button
              key={p.label}
              title={p.text}
              disabled={a.busy}
              onClick={() => a.ask(p.text, p.intent)}
            >
              <p.icon />
              {p.label}
            </button>
          ))}
        <span className="provider">
          {a.available === null
            ? "Checking…"
            : a.available
              ? "NVIDIA NIM"
              : "Local only"}
        </span>
      </div>
    </div>
  );
}
export function AnalystPanel({
  a,
  city,
  plan,
  feed,
  close,
  apply,
  see,
  focus,
}: {
  a: Analyst;
  city: City;
  plan: Plan;
  feed: Feed;
  close: () => void;
  apply: (p: Plan) => void;
  see: (r: Incident) => void;
  focus: (v: View) => void;
}) {
  const { draft, answer } = a;
  const [copied, copy] = useState(false);
  const radius = answer?.result.intent.radius || 250;
  const stats = useMemo(
    () => (draft ? inspect(city, draft, feed, radius) : null),
    [draft, city, feed.checked, feed.error, radius],
  );
  const rankings = useMemo(
    () =>
      answer?.result.plans.map((r) => {
        const sites = hospitalImpact(city, r.plan);
        return {
          ...r,
          affected: sites.filter((h) => Math.round(h.after - h.before) > 0)
            .length,
          lost: sites.filter((h) => !isFinite(h.after) && isFinite(h.before))
            .length,
        };
      }),
    [city, answer?.result],
  );
  const changed = !!draft && !samePlan(city, plan, draft);
  const action = answer?.result.intent.action;
  const fastest = stats?.sites
    .filter((h) => isFinite(h.after) && h.node !== draft?.start.node)
    .sort((a, b) => a.after - b.after)
    .slice(0, 3);
  const newRequest = () => {
    a.reset();
    focus({});
    a.field.current?.focus();
  };
  const destinations =
    draft?.cuts.map((c) => road(city, c.edge)).join(", ") || "None";
  const previous = useMemo(
    () =>
      draft &&
      draft.start.node === plan.start.node &&
      draft.end.node === plan.end.node
        ? analyze(city, plan).after
        : null,
    [draft, plan, city],
  );
  const impact =
    stats?.after && stats.before
      ? delta(stats.after.seconds - stats.before.seconds)
      : "No route";
  function copySummary() {
    if (!stats || !draft) return;
    const text = [
      "WorldSignal · London",
      draft.start.name + " → " + draft.end.name,
      "Simulated closures · " + destinations,
      "Baseline · " + formatTrip(stats.before),
      "Scenario · " + formatTrip(stats.after),
      "Time change · " + impact,
      ...(rankings ?? []).map(
        (r) =>
          r.name +
          " · " +
          delta(r.delta) +
          " vs comparison start · " +
          r.affected +
          " hospital sites affected vs clear roads",
      ),
      ...stats.affected.map((h) => h.name + " · " + delta(h.after - h.before)),
      stats.near
        ? "TfL reports within " +
          radius +
          " m · " +
          stats.near.length +
          " · checked " +
          new Date(feed.checked).toISOString()
        : "TfL proximity unavailable",
      "Road data © OpenStreetMap contributors · " + city.streets.date,
      "Powered by TfL Open Data. Contains OS data © Crown copyright and database rights 2016. Geomni UK Map data © and database rights [2019].",
      "Modelled free flow. No live traffic speeds or turn restrictions.",
    ].join("\n");
    navigator.clipboard
      .writeText(text)
      .then(() => {
        copy(true);
        setTimeout(() => copy(false), 1600);
      })
      .catch(() => window.prompt("Copy analysis", text));
  }
  return (
    <div className="analyst">
      <div className="row title">
        <h2>Route analyst</h2>
        <button className="ic" onClick={close} title="Back to scenario">
          <X />
        </button>
      </div>
      {a.busy && (
        <div className="working" role="status">
          <LoaderCircle className="spin" />
          Interpreting your question…{" "}
          <button className="text" onClick={a.stop}>
            Stop
          </button>
        </div>
      )}
      {a.error && (
        <p role="alert" className="problem">
          {a.error} {answer ? "Previous result retained." : ""}
        </p>
      )}
      {!answer && !a.busy && (
        <>
          <p>
            {a.available
              ? "Ask a question above or choose a local tool."
              : "Choose a local tool."}{" "}
            Review the result before applying it.
          </p>
          {presets.map((p) => (
            <button
              key={p.label}
              aria-label={p.label}
              className="entry"
              onClick={() => a.ask(p.text, p.intent)}
            >
              <p.icon />
              <div>
                <b>{p.label}</b>
                <small>{p.text}</small>
              </div>
              <ChevronRight />
            </button>
          ))}
          {a.available && (
            <>
              <h3>Try a question</h3>
              {[
                "What if Lambeth Bridge closes too?",
                "Drive from Trafalgar Square to The Shard with all roads open.",
                "Which hospitals are affected if both Westminster Bridge and Waterloo Bridge close?",
              ].map((q) => (
                <button
                  className="example"
                  key={q}
                  onClick={() => {
                    a.write(q);
                    a.field.current?.focus();
                  }}
                >
                  {q}
                  <ArrowUpRight />
                </button>
              ))}
              <p>
                Typed questions and current place and road names go to NVIDIA
                for interpretation. Quick tools and all travel calculations run
                locally.
              </p>
            </>
          )}
        </>
      )}
      {answer && draft && stats && (
        <>
          <div className="query">
            <small>
              {answer.source} / {changed ? "Preview" : "Current trip"}
            </small>
            <div>{answer.question}</div>
          </div>
          <div className="tripHeading">
            {draft.start.name} → {draft.end.name}
          </div>
          {rankings && rankings.length > 0 && (
            <section className="ranking">
              <h3>Individual closures</h3>
              <p>
                One at a time,{" "}
                {answer.result.base.cuts.length
                  ? "keeping " +
                    answer.result.base.cuts
                      .map((c) => road(city, c.edge))
                      .join(", ") +
                    " closed"
                  : "starting with clear roads"}
                . Select a row to inspect its route.
              </p>
              {rankings.map((r, index) => (
                <button
                  className={"rank " + (index === answer.index ? "chosen" : "")}
                  key={index}
                  disabled={a.busy}
                  onClick={() => a.choose(index)}
                >
                  <div>
                    <b>{r.name}</b>
                    <small>
                      {r.affected} hospital sites affected vs clear roads
                      {r.lost ? " · " + r.lost + " cut off" : ""}
                    </small>
                  </div>
                  <strong>{r.trip ? delta(r.delta) : "No route"}</strong>
                </button>
              ))}
            </section>
          )}
          <p className="cutnames">
            Simulated closures · <b>{destinations}</b>
          </p>
          <div className="reading">
            <div className="row">
              <h3>{impact}</h3>
              <small>vs clear roads</small>
            </div>
            <div className="row">
              <span>Clear roads</span>
              <b>{formatTrip(stats.before)}</b>
            </div>
            <div className="row">
              <span>Preview</span>
              <b>{formatTrip(stats.after)}</b>
            </div>
            {changed && previous && stats.after && (
              <div className="row">
                <span>vs active scenario</span>
                <b>{delta(stats.after.seconds - previous.seconds)}</b>
              </div>
            )}
            {!!stats.via.length && (
              <p>
                Detour via <b>{stats.via.join(", ")}</b>.
              </p>
            )}
            {!stats.after && (
              <p>
                There is no path through the study area. Check if an endpoint is
                on a closed street.
              </p>
            )}
          </div>
          {changed && (
            <button
              className="primary"
              disabled={a.busy}
              onClick={() => apply(draft)}
            >
              <Check />
              Apply preview
            </button>
          )}
          <div className={"breakdown " + action}>
            <section className="hospitals">
              <h3>Hospital access</h3>
              {action === "access" && !!fastest?.length && (
                <div className="nearest">
                  <small>Shortest modelled drives from A</small>
                  {fastest.map((h) => (
                    <button
                      key={h.name}
                      className="reportLine"
                      title="Preview route to hospital"
                      onClick={() => a.inspectSite(h.name, h.node)}
                    >
                      <span>{h.name}</span>
                      <b>{duration(h.after)}</b>
                    </button>
                  ))}
                  <p>
                    Site points may differ from entrances. No information on
                    emergency services or capacity.
                  </p>
                </div>
              )}
              <p>
                From {draft.start.name}, {stats.affected.length} of{" "}
                {stats.sites.length} sites take longer or lose access compared
                with clear roads.{" "}
                {stats.lost.length > 0 && stats.lost.length + " unreachable."}
              </p>
              {stats.affected.slice(0, 8).map((h) => (
                <button
                  key={h.name}
                  className="reportLine"
                  title="Preview route to hospital"
                  onClick={() => a.inspectSite(h.name, h.node)}
                >
                  <span>{h.name}</span>
                  <b>{delta(h.after - h.before)}</b>
                </button>
              ))}
              {stats.affected.length > 8 && (
                <details>
                  <summary>See all {stats.affected.length} sites</summary>
                  {stats.affected.slice(8).map((h) => (
                    <div className="reportLine" key={h.name}>
                      <span>{h.name}</span>
                      <b>{delta(h.after - h.before)}</b>
                    </div>
                  ))}
                </details>
              )}
            </section>
            <section className="near">
              <h3>Nearby reports</h3>
              <p>
                {!stats.after
                  ? "No route to check."
                  : stats.near === null
                    ? "Current TfL data unavailable."
                    : stats.near.length +
                      " within " +
                      radius +
                      " m of this route · TfL checked " +
                      new Date(feed.checked).toLocaleTimeString("en-GB", {
                        timeZone: "Europe/London",
                      }) +
                      " London time. Proximity alone does not confirm a delay."}
              </p>
              {stats.near?.map(({ incident, meters }) => (
                <button
                  className="reportLine"
                  key={incident.id}
                  onClick={() => {
                    if (changed) focus({ point: incident.point, zoom: 16 });
                    else see(incident);
                  }}
                  title={incident.detail}
                >
                  <span>
                    {incident.title}
                    <small>
                      {incident.category} · {incident.severity}
                    </small>
                    {changed && (
                      <small>{incident.update || incident.detail}</small>
                    )}
                  </span>
                  <b>{Math.round(meters)} m</b>
                </button>
              ))}
            </section>
          </div>
          <p>
            Free-flow estimates exclude traffic and signal delays. Locations and
            road names are matched against the local street index.
          </p>
          <div className="row">
            <button className="secondary" onClick={copySummary}>
              <Copy />
              {copied ? "Copied" : "Copy report"}
            </button>
            <button className="text" onClick={newRequest}>
              <Route />
              New analysis
            </button>
          </div>
        </>
      )}
    </div>
  );
}
