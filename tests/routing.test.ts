import test from "node:test";
import assert from "node:assert/strict";
import { Network, type Streets } from "../src/routing.ts";

function streets(nodes: Streets["nodes"], edges: Streets["edges"]): Streets {
  return { date: "test", bounds: [0, 0, 1, 1], nodes, edges };
}

test("routes minimize travel time and respect one-way edges and closures", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0],
        [0.001, 0.001],
        [0.002, 0],
      ],
      [
        [0, 1, "Slow", 5, 1, "residential"],
        [1, 3, "Slow", 5, 1, "residential"],
        [0, 2, "Fast", 80, 1, "primary"],
        [2, 3, "Fast", 80, 1, "primary"],
      ],
    ),
  );
  const fast = network.route(0, 3, new Set());
  assert.ok(fast);
  assert.deepEqual(fast.edges, [2, 3]);
  assert.equal(fast.points.length, 3);
  assert.ok(fast.meters > 310 && fast.meters < 320);
  assert.ok(Math.abs(fast.seconds - fast.meters / (80 / 3.6)) < 1e-8);
  assert.deepEqual(network.route(0, 3, new Set([2]))?.edges, [0, 1]);
  assert.equal(network.route(3, 0, new Set()), null);
  assert.equal(network.route(0, 3, new Set([0, 2])), null);
  assert.deepEqual(network.route(1, 1, new Set()), {
    points: [[0.001, 0]],
    meters: 0,
    seconds: 0,
    edges: [],
  });
  assert.equal(network.route(-1, 0, new Set()), null);
});

test("two-way edges can be traversed in either direction", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0],
      ],
      [[0, 1, "Lane", 30, 0, "residential"]],
    ),
  );
  assert.deepEqual(network.route(1, 0, new Set())?.edges, [0]);
  assert.equal(network.route(1, 0, new Set([0])), null);
});

test("snapping measures distance to segments and ignores isolated road islands", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0],
        [0.002, 0],
        [0.0005, 0.0001],
        [0.0006, 0.0001],
      ],
      [
        [0, 1, "Main", 30, 0, "residential"],
        [1, 2, "Main", 30, 0, "residential"],
        [3, 4, "Island", 30, 0, "residential"],
      ],
    ),
  );
  const snap = network.nearest([0.0005, 0.0001]);
  assert.equal(snap.edge, 0);
  assert.ok(snap.meters > 10 && snap.meters < 12);
  assert.ok(snap.node === 0 || snap.node === 1);
});

test("section includes both directions up to junctions; whole street crosses junctions", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0],
        [0.002, 0],
        [0.003, 0],
        [0.004, 0],
        [0.002, 0.001],
      ],
      [
        [0, 1, "Bridge", 30, 1, "primary"],
        [1, 0, "Bridge", 30, 1, "primary"],
        [1, 2, "Bridge", 30, 1, "primary"],
        [2, 1, "Bridge", 30, 1, "primary"],
        [2, 3, "Bridge", 30, 1, "primary"],
        [3, 2, "Bridge", 30, 1, "primary"],
        [3, 4, "Bridge", 30, 1, "primary"],
        [4, 3, "Bridge", 30, 1, "primary"],
        [2, 5, "Cross Street", 30, 0, "residential"],
      ],
    ),
  );
  assert.deepEqual(network.section(2), [0, 1, 2, 3]);
  assert.deepEqual(network.section(2, true), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(network.route(0, 4, new Set(network.section(2, true))), null);
  assert.deepEqual(network.section(-1), []);
});

test("equal-time routes are deterministic", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0.001],
        [0.001, -0.001],
        [0.002, 0],
      ],
      [
        [0, 1, "A", 30, 0, "road"],
        [1, 3, "A", 30, 0, "road"],
        [0, 2, "B", 30, 0, "road"],
        [2, 3, "B", 30, 0, "road"],
      ],
    ),
  );
  const first = network.route(0, 3, new Set());
  assert.ok(first);
  assert.deepEqual(first.edges, [0, 1]);
  assert.deepEqual(network.route(0, 3, new Set()), first);
});

test("access returns fastest-route statistics in destination order, including unreachable nodes", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0],
        [0.001, 0.001],
        [0.002, 0],
        [0.1, 0],
      ],
      [
        [0, 1, "Slow", 5, 1, "road"],
        [1, 3, "Slow", 5, 1, "road"],
        [0, 2, "Fast", 80, 1, "road"],
        [2, 3, "Fast", 80, 1, "road"],
      ],
    ),
  );
  const route = network.route(0, 3, new Set());
  assert.ok(route);
  const access = network.access(0, [3, 0, 4, 3, -1], new Set());
  assert.deepEqual(access, [
    { seconds: route.seconds, meters: route.meters },
    { seconds: 0, meters: 0 },
    { seconds: Infinity, meters: Infinity },
    { seconds: route.seconds, meters: route.meters },
    { seconds: Infinity, meters: Infinity },
  ]);
  const detour = network.route(0, 3, new Set([2]));
  assert.ok(detour);
  assert.deepEqual(network.access(0, [3], new Set([2])), [
    { seconds: detour.seconds, meters: detour.meters },
  ]);
  assert.deepEqual(network.access(-1, [0], new Set()), [
    { seconds: Infinity, meters: Infinity },
  ]);
  assert.deepEqual(network.access(0, [], new Set()), []);
});

test("whole streets include nearby parallel carriageways transitively without distant namesakes", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0],
        [0, 0.0003],
        [0.001, 0.0003],
        [0, 0.0006],
        [0.001, 0.0006],
        [0, 0.002],
        [0.001, 0.002],
      ],
      [
        [0, 1, "King’s Road", 30, 1, "primary"],
        [3, 2, "KING'S  ROAD", 30, 1, "primary"],
        [4, 5, "King's Road", 30, 1, "primary"],
        [6, 7, "King's Road", 30, 1, "primary"],
      ],
    ),
  );
  assert.deepEqual(network.section(0, true), [0, 1, 2]);
  assert.deepEqual(network.section(1, true), [0, 1, 2]);
  assert.deepEqual(network.section(3, true), [3]);
});

test("zero-length edges do not connect nodes or become snap and closure candidates", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0, 0],
        [0.001, 0],
      ],
      [
        [0, 1, "Zero", 30, 0, "road"],
        [1, 2, "Road", 30, 0, "road"],
      ],
    ),
  );
  assert.equal(network.route(0, 2, new Set()), null);
  assert.deepEqual(network.section(0), []);
  assert.equal(network.nearest([0, 0]).edge, 1);
});

test("pin chooses a node in the largest strongly connected component", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0],
        [0.002, 0],
        [0.003, 0],
        [0.004, 0],
        [0.005, 0],
      ],
      [
        [0, 1, "Main", 30, 0, "road"],
        [1, 2, "Main", 30, 0, "road"],
        [2, 3, "Exit", 30, 1, "road"],
        [3, 4, "Island", 30, 0, "road"],
        [4, 5, "Exit", 30, 1, "road"],
      ],
    ),
  );
  const pin = network.pin([0.003, 0]);
  assert.equal(pin.node, 2);
  assert.equal(pin.edge, 1);
  assert.ok(pin.meters > 100 && pin.meters < 120);
  assert.ok(network.route(pin.node, 0, new Set()));
  assert.ok(network.route(0, pin.node, new Set()));
  assert.equal(network.pin([0.001, 0]).node, 1);
});

test("pin falls back to the main weak component for entirely one-way graphs", () => {
  const network = new Network(
    streets(
      [
        [0, 0],
        [0.001, 0],
        [0.002, 0],
        [0.01, 0],
        [0.011, 0],
      ],
      [
        [0, 1, "Main", 30, 1, "road"],
        [1, 2, "Main", 30, 1, "road"],
        [3, 4, "Island", 30, 1, "road"],
      ],
    ),
  );
  assert.equal(network.pin([0.001, 0]).node, 1);
  assert.equal(network.pin([0.01, 0]).node, 2);
  assert.throws(
    () => new Network(streets([], [])).pin([0, 0]),
    /no road segments/,
  );
});
