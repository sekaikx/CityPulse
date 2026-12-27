import test from "node:test";
import assert from "node:assert/strict";
import { tripHash, readTrip, reportHTML } from "../src/share.ts";
import type { City, Plan, Incident } from "../src/model.ts";
import { Network, type Streets } from "../src/routing.ts";

const streets: Streets = {
  date: "2026-12-27T17:26:33Z",
  bounds: [-1, -1, 1, 1],
  nodes: [
    [0, 0],
    [0.001, 0],
    [0.002, 0],
    [0.001, 0.001],
  ],
  edges: [
    [0, 1, "High Street", 30, 0, "residential"],
    [1, 2, "Main Road", 30, 0, "residential"],
    [0, 3, "Bridge", 30, 0, "primary"],
    [3, 2, "River Road", 30, 0, "primary"],
  ],
};
const city = { streets, net: new Network(streets) } as City;
const plan: Plan = {
  start: { name: "King’s Cross", node: 0 },
  end: { name: "Waterloo", node: 2 },
  cuts: [{ edge: 0, whole: false }],
};

test("shared trips round trip Unicode and reject invalid snapshots", () => {
  const hash = tripHash(city, plan);
  assert.deepEqual(readTrip(city, tripHash(city, plan, 2)), {
    ...plan,
    backup: 2,
  });
  assert.throws(() => tripHash(city, plan, 3));
  assert.match(hash, /^#trip=[A-Za-z0-9_-]+$/);
  assert.deepEqual(readTrip(city, hash), plan);
  assert.equal(
    readTrip({ ...city, streets: { ...streets, date: "other" } }, hash),
    null,
  );
  for (const bad of [
    "",
    "#trip=!",
    "#trip=" + "a".repeat(13000),
    "#trip=e30",
    "#trip=_w",
  ])
    assert.equal(readTrip(city, bad), null);
  assert.throws(() =>
    tripHash(city, { ...plan, start: { name: "Bad", node: -1 } }),
  );
  assert.throws(() =>
    tripHash(city, { ...plan, cuts: Array(65).fill(plan.cuts[0]) }),
  );
});

test("report is standalone and escapes untrusted names and reports", () => {
  const incident: Incident = {
    id: "1",
    title: "<script>alert(1)</script>",
    point: [0.001, 0.001],
    category: "Works",
    severity: "",
    detail: "",
    update: "<img src=x>",
    updated: "",
    closed: [],
  };
  const html = reportHTML(
    city,
    { ...plan, cuts: [], start: { ...plan.start, name: '<img onerror="x">' } },
    { items: [incident], checked: 1000, error: true },
  );
  assert.match(html, /<svg /);
  assert.match(html, /<polyline /);
  assert.match(html, /High Street/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img onerror=&quot;x&quot;&gt;/);
  assert.doesNotMatch(html, /<script|<img /i);
  assert.match(html, /latest check failed/);
});
