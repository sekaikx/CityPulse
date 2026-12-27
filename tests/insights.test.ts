import test from "node:test";
import assert from "node:assert/strict";
import {
  nearbyReports,
  hospitalImpact,
  rankClosures,
} from "../src/insights.ts";
import type { City, Incident, Plan, Trip } from "../src/model.ts";
import { Network, type Streets } from "../src/routing.ts";

const streets: Streets = {
  date: "test",
  bounds: [-1, -1, 1, 1],
  nodes: [
    [0, 0],
    [0.001, 0],
    [0.001, 0.001],
    [0.002, 0],
    [0.1, 0.1],
  ],
  edges: [
    [0, 3, "A", 80, 1, "road"],
    [0, 1, "B", 40, 1, "road"],
    [1, 3, "B", 40, 1, "road"],
    [0, 2, "C", 15, 1, "road"],
    [2, 3, "C", 15, 1, "road"],
  ],
};
const net = new Network(streets);
const city = {
  net,
  hospitals: [
    { name: "Hospital", node: 3 },
    { name: "Island", node: 4 },
  ],
} as unknown as City;
const plan: Plan = {
  start: { name: "Start", node: 0 },
  end: { name: "End", node: 3 },
  cuts: [{ edge: 0, whole: true }],
};

function incident(id: string, point: Incident["point"]): Incident {
  return {
    id,
    point,
    title: id,
    category: "",
    severity: "",
    detail: "",
    update: "",
    updated: "",
    closed: [],
  };
}

test("nearby reports use distance to segment interiors and sort by distance", () => {
  const trip: Trip = {
    points: [
      [0, 0],
      [0.01, 0],
    ],
    meters: 1112,
    seconds: 100,
    edges: [],
  };
  const found = nearbyReports(
    [
      incident("far", [0.005, 0.001]),
      incident("on", [0.005, 0]),
      incident("outside", [0.005, 0.003]),
      incident("end", [0.01, 0.0005]),
    ],
    trip,
  );
  assert.deepEqual(
    found.map((x) => x.incident.id),
    ["on", "end", "far"],
  );
  assert.equal(found[0].meters, 0);
  assert.ok(found[2].meters > 110 && found[2].meters < 112);
  assert.deepEqual(
    nearbyReports([incident("on", [0, 0])], { ...trip, points: [] }),
    [],
  );
  assert.equal(
    nearbyReports([incident("on", [0, 0])], { ...trip, points: [[0, 0]] }, 0)
      .length,
    1,
  );
  assert.equal(
    nearbyReports(
      [incident("on", [0, 0])],
      {
        ...trip,
        points: [
          [0, 0],
          [0, 0],
        ],
      },
      0,
    ).length,
    1,
  );
});

test("hospital impact compares access before and after current cuts", () => {
  const impacts = hospitalImpact(city, plan);
  assert.deepEqual(
    impacts.map((x) => x.name),
    ["Hospital", "Island"],
  );
  assert.ok(impacts[0].after > impacts[0].before);
  assert.equal(impacts[0].before, net.route(0, 3, new Set())?.seconds);
  assert.equal(impacts[0].after, net.route(0, 3, new Set([0]))?.seconds);
  assert.equal(impacts[1].before, Infinity);
  assert.equal(impacts[1].after, Infinity);
  const closed = hospitalImpact(city, {
    ...plan,
    cuts: [
      { edge: 0, whole: true },
      { edge: 1, whole: true },
      { edge: 3, whole: true },
    ],
  });
  assert.equal(closed[0].after, Infinity);
});

test("candidate closures are independent of one another and relative to the current plan", () => {
  const candidates = [
    { edge: 3, whole: true },
    { edge: 1, whole: true },
    { edge: 0, whole: true },
  ];
  const ranked = rankClosures(city, plan, candidates);
  assert.deepEqual(
    ranked.map((x) => x.cut.edge),
    [1, 3, 0],
  );
  assert.ok(ranked[0].trip && ranked[0].delta > 0);
  assert.equal(ranked[1].delta, 0);
  assert.equal(ranked[2].delta, 0);
  const noRoute = rankClosures(
    city,
    { ...plan, cuts: [...plan.cuts, candidates[1]] },
    [candidates[0]],
  );
  assert.equal(noRoute[0].trip, null);
  assert.equal(noRoute[0].delta, Infinity);
  const alreadyClosed = rankClosures(
    city,
    { ...plan, cuts: [...plan.cuts, ...candidates] },
    [candidates[0]],
  );
  assert.equal(alreadyClosed[0].delta, 0);
  assert.equal(
    rankClosures(city, plan, Array(7).fill(candidates[0])).length,
    6,
  );
});
