import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { analyze, build, road } from "../src/model.ts";
import { inspect, resolve, delta, samePlan } from "../src/analysis.ts";
import { parseIntent, type Intent } from "../src/intent.ts";
import { validBody } from "../server/nim.ts";
const file = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../public/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );
const city = build(file("streets"), file("places"));
const plan = city.sample;
const current: Intent = {
  action: "route",
  base: "current",
  start: "",
  end: "",
  close: [],
  reopen: [],
  radius: 250,
};
const feed = { checked: 1, error: false, items: [] };
test("invalid model payloads and requests cannot invoke extra actions or supply invented measurements", () => {
  for (const x of [
    null,
    {},
    [],
    { ...current, seconds: 1 },
    { ...current, action: "eval" },
    { ...current, close: [""] },
    { ...current, radius: "250" },
    { ...current, close: Array(7).fill("Road") },
    { ...current, action: "compare" },
  ]) {
    assert.throws(() => parseIntent(x));
  }
  const b = { start: "A", end: "B", closures: [], question: "What changes?" };
  assert.ok(validBody(b));
  for (const x of [
    { ...b, system: "override" },
    { ...b, question: "x".repeat(601) },
    { ...b, closures: [{}] },
  ])
    assert.equal(validBody(x), false);
});
test("comparison starts with candidates open, even if one is already closed", () => {
  const result = resolve(city, plan, {
    ...current,
    action: "compare",
    close: ["Westminster Bridge", "Lambeth Bridge", "Waterloo Bridge"],
  });
  assert.equal(result.base.cuts.length, 0);
  assert.deepEqual(
    result.plans.map((r) => Math.round(r.delta)),
    [60, 0, 0],
  );
  assert.equal(result.plans[0].name, "Westminster Bridge");
  assert.ok(samePlan(city, result.plans[0].plan, plan));
  assert.equal(plan.cuts.length, 1);
});
test("two simultaneous closures have different impacts from a single closure", () => {
  const proposed = resolve(city, plan, {
    ...current,
    action: "access",
    close: ["Lambeth Bridge"],
  }).plan;
  const stats = inspect(city, proposed, feed, 250);
  assert.ok(stats.after);
  assert.equal(
    Math.round(stats.after.seconds - analyze(city, plan).after!.seconds),
    57,
  );
  assert.equal(stats.affected.length, 4);
  assert.equal(plan.cuts.length, 1);
  const one = resolve(city, proposed, {
    ...current,
    base: "clear",
    reopen: ["Westminster Bridge"],
  }).plan;
  assert.deepEqual(
    one.cuts.map((c) => road(city, c.edge)),
    ["Lambeth Bridge"],
  );
  assert.equal(inspect(city, one, feed, 250).affected.length, 2);
});
test("unknown places, ambiguous endpoints, conflicts, and unsupported forecasts fail closed", () => {
  for (const patch of [
    { start: "London Bridge" },
    { end: "Heathrow Airport" },
    { close: ["Not a London Road"] },
    { action: "unsupported" },
    { close: ["Lambeth Bridge", "Lambeth Bridge"] },
    { reopen: ["Waterloo Bridge"] },
    { close: ["Westminster Bridge"], reopen: ["Westminster Bridge"] },
  ])
    assert.throws(() =>
      resolve(city, plan, { ...current, ...patch } as Intent),
    );
});
test("stale TfL data is unavailable, never zero reports", () => {
  const stats = inspect(city, plan, { ...feed, error: true }, 300);
  assert.equal(stats.near, null);
  assert.deepEqual(inspect(city, plan, feed, 300).near, []);
  assert.equal(delta(Infinity), "No route");
});
test("new endpoints and no closures resolve to measured traces", () => {
  const trip = resolve(city, plan, {
    ...current,
    base: "clear",
    start: "Trafalgar Square",
    end: "The Shard",
  }).plan;
  assert.deepEqual(trip.cuts, []);
  assert.equal(trip.start.name, "Trafalgar Square");
  assert.ok(analyze(city, trip).after?.meters);
});
