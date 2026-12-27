import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alternatives } from "../src/alternatives.ts";
import {
  analyze,
  build,
  type City,
  type Plan,
  type Place,
} from "../src/model.ts";
import { Network, type Streets } from "../src/routing.ts";

const streets: Streets = {
  date: "test",
  bounds: [-1, -1, 1, 1],
  nodes: [
    [0, 0],
    [0.001, 0],
    [0.002, 0],
    [0.001, 0.001],
    [0.001, -0.001],
    [0.001, 0.002],
  ],
  edges: [
    [0, 1, "Direct", 50, 0, "primary"],
    [1, 2, "Direct", 50, 0, "primary"],
    [0, 3, "North Bridge", 40, 0, "primary"],
    [3, 2, "North Bridge", 40, 0, "primary"],
    [0, 4, "South Bridge", 42, 0, "primary"],
    [4, 2, "South Bridge", 42, 0, "primary"],
    [3, 5, "Closed Road", 30, 0, "road"],
  ],
};
const net = new Network(streets);
const city = { streets, net } as unknown as City;
const plan: Plan = {
  start: { name: "A", node: 0 },
  end: { name: "B", node: 2 },
  cuts: [{ edge: 6, whole: true }],
};

function expectedMetrics(trip: { edges: number[] }, data: Streets) {
  const rad = Math.PI / 180;
  let meters = 0,
    seconds = 0;
  for (const id of trip.edges) {
    const [a, b, , speed] = data.edges[id];
    const p = data.nodes[a],
      q = data.nodes[b];
    const h =
      Math.sin(((q[1] - p[1]) * rad) / 2) ** 2 +
      Math.cos(p[1] * rad) *
        Math.cos(q[1] * rad) *
        Math.sin(((q[0] - p[0]) * rad) / 2) ** 2;
    const distance = 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
    meters += distance;
    seconds += distance / (speed / 3.6);
  }
  return { meters, seconds };
}

test("alternatives are distinct, feasible and use unpenalized metrics", () => {
  const primary = net.route(0, 2, new Set());
  assert.ok(primary);
  const result = alternatives(city, plan, primary);
  assert.equal(result.length, 2);
  assert.deepEqual(
    new Set(result.map((x) => x.via)),
    new Set(["North Bridge", "South Bridge"]),
  );
  for (const { trip, overlap } of result) {
    assert.ok(overlap >= 0 && overlap < 0.8);
    assert.ok(!trip.edges.includes(6));
    assert.deepEqual(trip.points[0], streets.nodes[0]);
    assert.deepEqual(trip.points.at(-1), streets.nodes[2]);
    assert.ok(
      trip.seconds >= primary.seconds && trip.seconds <= primary.seconds * 1.8,
    );
    const expected = expectedMetrics(trip, streets);
    assert.ok(Math.abs(trip.meters - expected.meters) < 1e-8);
    assert.ok(Math.abs(trip.seconds - expected.seconds) < 1e-8);
  }
  assert.deepEqual(alternatives(city, plan, primary), result);
});

test("no route is offered when the only path is closed", () => {
  const simple = { ...streets, edges: streets.edges.slice(0, 2) };
  const network = new Network(simple);
  const primary = network.route(0, 2, new Set());
  assert.ok(primary);
  assert.deepEqual(
    alternatives(
      { streets: simple, net: network } as unknown as City,
      { ...plan, cuts: [] },
      primary,
    ),
    [],
  );
  assert.deepEqual(
    alternatives(city, plan, { points: [], edges: [], meters: 0, seconds: 0 }),
    [],
  );
});

test("London sample produces viable detours honoring the bridge closure", () => {
  const read = (name: string) =>
    JSON.parse(
      readFileSync(new URL(`../public/${name}.json`, import.meta.url), "utf8"),
    );
  const london = build(read("streets") as Streets, read("places") as Place[]);
  const { after, banned } = analyze(london, london.sample);
  assert.ok(after);
  const result = alternatives(london, london.sample, after);
  assert.ok(result.length >= 1 && result.length <= 2);
  assert.ok(result.some((x) => /bridge/i.test(x.via)));
  for (const { trip, overlap } of result) {
    assert.ok(overlap <= 0.8);
    assert.ok(trip.edges.every((id) => !banned.has(id)));
    assert.ok(
      trip.seconds <= after.seconds * 1.8 && trip.meters <= after.meters * 1.8,
    );
  }
});
