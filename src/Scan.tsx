import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { type City, type Plan, type Trip, type Closure } from "./model";
import { delta } from "./analysis";
import {
  alongRoute,
  distanceChange,
  trial,
  groupTrials,
  type Trial,
} from "./journey";
export function Scan({
  city,
  plan,
  primary,
  preview,
  back,
}: {
  city: City;
  plan: Plan;
  primary: Trip;
  preview: (c: Closure) => void;
  back: () => void;
}) {
  const roads = useMemo(
    () => alongRoute(city, primary).slice(0, 24),
    [city, primary],
  );
  const [rows, store] = useState<Trial[]>([]);
  useEffect(() => {
    let stop = false;
    async function run() {
      store([]);
      for (const item of roads) {
        await new Promise((r) => setTimeout(r, 20));
        if (stop) return;
        const row = trial(city, plan, primary, item.edge);
        store((r) => [...r, row]);
      }
    }
    run();
    return () => {
      stop = true;
    };
  }, [city, plan, primary, roads]);
  const groups = groupTrials(rows);
  const lost = groups.find((g) => !g[0].trip);
  const small = rows.filter((r) => r.delay < 10);
  const big = groups.filter((g) => g[0].trip && g[0].delay >= 10);
  return (
    <div className="scan">
      <button className="back" onClick={back}>
        <ArrowLeft />
        Back to trip
      </button>
      <h2>Which roads matter most?</h2>
      <p>
        Testing up to 24 named stretches on your fastest route, one at a time.
        Existing closures stay in place.
      </p>
      <div className="row">
        <b>
          {rows.length === roads.length ? "Test complete" : "Testing closures…"}
        </b>
        <small>
          {rows.length} / {roads.length} roads
        </small>
      </div>
      <progress max={roads.length || 1} value={rows.length} />
      {!roads.length && (
        <p>
          This route has no named streets. Select a segment on the map to test a
          closure.
        </p>
      )}
      {big.map((g) => (
        <section className="outcome" key={g[0].name}>
          <div className="row">
            <b>Via {g[0].via}</b>
            <strong>{delta(g[0].delay)}</strong>
          </div>
          <small>
            {distanceChange(g[0].trip!.meters - primary.meters)} ·{" "}
            {g.length === 1 ? "Test this road" : "Same detour for each road"}
          </small>
          {g.map((r) => (
            <button key={r.name} onClick={() => preview(r.cut)}>
              {r.name}
              <ChevronRight />
            </button>
          ))}
        </section>
      ))}
      {!!lost && (
        <section className="outcome">
          <b>
            <TriangleAlert size={14} /> No route in this area
          </b>
          <p>
            Closing any of these can cut off the start or destination. Try
            moving that pin.
          </p>
          {lost.map((r) => (
            <button key={r.name} onClick={() => preview(r.cut)}>
              {r.name}
              <ChevronRight />
            </button>
          ))}
        </section>
      )}
      {!!small.length && (
        <details>
          <summary>
            <ChevronRight />
            {small.length} roads add under 10 seconds
          </summary>
          {small.map((r) => (
            <button
              className="entry"
              key={r.name}
              onClick={() => preview(r.cut)}
            >
              <div>{r.name}</div>
              <small>{delta(r.delay)}</small>
            </button>
          ))}
        </details>
      )}
    </div>
  );
}
