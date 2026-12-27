import test from "node:test";
import assert from "node:assert/strict";
import { Network, type Streets } from "../src/routing.ts";
import type { City, Plan } from "../src/model.ts";
import {
  streetRuns,
  corridor,
  alongRoute,
  trial,
  groupTrials,
  postcode,
  pinAt,
  distanceChange,
  minutes,
  withCut,
} from "../src/journey.ts";

const streets: Streets = {
  date: "test",
  bounds: [-0.01, -0.01, 0.01, 0.01],
  nodes: [
    [0, 0],
    [0.001, 0],
    [0.002, 0],
    [0.001, 0.001],
  ],
  edges: [
    [0, 1, "Main Road", 40, 0, "primary"],
    [1, 2, "Main Road", 40, 0, "primary"],
    [0, 3, "Waterloo Bridge", 30, 0, "primary"],
    [3, 2, "Waterloo Bridge", 30, 0, "primary"],
  ],
};
const net = new Network(streets);
const city = { streets, net } as unknown as City;
const plan: Plan = {
  start: { name: "A", node: 0 },
  end: { name: "B", node: 2 },
  cuts: [],
};

test("street scans group contiguous names and identify a different bridge corridor", () => {
  const primary = net.route(0, 2, new Set())!;
  const detour = net.route(0, 2, new Set([0, 1]))!;
  assert.deepEqual(
    streetRuns(city, primary).map((r) => r.name),
    ["Main Road"],
  );
  assert.equal(alongRoute(city, detour)[0].name, "Waterloo Bridge");
  assert.equal(corridor(city, detour, primary), "Waterloo Bridge");
  const row = trial(city, plan, primary, 0);
  assert.ok(row.trip);
  assert.ok(row.delay > 0);
  assert.equal(groupTrials([row, { ...row, name: "Same detour" }]).length, 1);
});

test("postcode validation and map pins respect bounds and road distance", () => {
  assert.equal(postcode(" sw1a  1aa "), "SW1A1AA");
  assert.equal(postcode("SW1A"), null);
  assert.equal(postcode("London"), null);
  assert.equal(pinAt(city, [0, 0], "Origin").name, "Origin");
  assert.throws(() => pinAt(city, [1, 1]), /Outside the selected area/);
  assert.throws(
    () => pinAt(city, [0.009, 0.009]),
    /No usable road within 250 m/,
  );
});

test("distance and time changes retain signs and existing cuts update in place", () => {
  assert.equal(distanceChange(0.1), "Same distance");
  assert.equal(distanceChange(250), "+250 m");
  assert.equal(distanceChange(-1250), "−1.25 km");
  assert.equal(minutes(Infinity), "No route");
  assert.equal(minutes(120), "2 min");
  const updated = withCut(withCut(plan, { edge: 0, whole: false }), {
    edge: 0,
    whole: true,
  });
  assert.deepEqual(updated.cuts, [{ edge: 0, whole: true }]);
  assert.deepEqual(plan.cuts, []);
});
