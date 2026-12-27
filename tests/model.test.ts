import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyze, build, geojson, reports, type Place } from "../src/model.ts";
import type { Streets } from "../src/routing.ts";

const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../public/${name}.json`, import.meta.url), "utf8"),
  );
const city = build(read("streets") as Streets, read("places") as Place[]);

test("whole Waterloo Bridge closures cover all its named carriageways", () => {
  const ids = city.streets.edges.flatMap((e, i) =>
    e[2] === "Waterloo Bridge" ? [i] : [],
  );
  assert.ok(ids.length > 1);
  const expected = new Set(ids);
  for (const id of ids)
    assert.deepEqual(new Set(city.net.section(id, true)), expected);
});

test("Victoria to Waterloo reroutes across a different bridge when Westminster Bridge closes", () => {
  const { before, after, banned } = analyze(city, city.sample);
  assert.ok(before && after);
  const names = (ids: number[]) =>
    new Set(ids.map((id) => city.streets.edges[id][2]));
  assert.ok(names(before.edges).has("Westminster Bridge"));
  assert.ok(!names(after.edges).has("Westminster Bridge"));
  assert.ok(names(after.edges).has("Lambeth Bridge"));
  assert.ok(after.seconds > before.seconds);
  assert.ok(after.meters > before.meters);
  assert.ok(banned.size > 0);
  assert.ok(after.edges.every((id) => !banned.has(id)));
  assert.deepEqual(
    before.points[0],
    city.streets.nodes[city.sample.start.node],
  );
  assert.deepEqual(
    after.points.at(-1),
    city.streets.nodes[city.sample.end.node],
  );
});

test("GeoJSON exports both routes, endpoints and the closed segments", () => {
  const { before, after, banned } = analyze(city, city.sample);
  assert.ok(before && after);
  const result = geojson(city, city.sample);
  assert.equal(result.type, "FeatureCollection");
  assert.match(result.attribution, /OpenStreetMap/);
  assert.equal(result.features.length, 4 + banned.size);
  assert.deepEqual(result.features[0].geometry.coordinates, before.points);
  assert.deepEqual(result.features[1].geometry.coordinates, after.points);
  assert.ok(
    "scenario" in result.features[0].properties &&
      "scenario" in result.features[1].properties,
  );
  assert.equal(result.features[0].properties.scenario, "baseline");
  assert.equal(result.features[1].properties.scenario, "with closures");
  assert.equal(
    result.features.filter(
      (f) => "closed" in f.properties && f.properties.closed,
    ).length,
    banned.size,
  );
});

test("TfL parser retains active in-bounds reports and interprets street closures", () => {
  const base = {
    id: "abc",
    status: "Active",
    location: "WESTMINSTER BRIDGE (A302)",
    point: "[-0.119,51.501]",
    category: "Works",
    severity: "Moderate",
    comments: "Roadworks",
    currentUpdate: "Lane works",
    currentUpdateDateTime: "2026-12-27T10:00:00Z",
    lastModifiedTime: "2026-12-27T09:00:00Z",
    streets: [
      {
        closure: "Closed",
        name: "Westminster Bridge",
        directions: "Northbound",
      },
      { closure: "Open", name: "Other road", directions: "" },
    ],
  };
  const result = reports(
    [
      base,
      { ...base, status: "Cleared" },
      { ...base, point: "[0,0]" },
      { ...base, point: "bad" },
      {
        ...base,
        id: "long",
        status: "Active Long Term",
        geography: { coordinates: [-0.12, 51.5] },
      },
    ],
    city.streets.bounds,
  );
  assert.equal(result.length, 2);
  assert.deepEqual(result[0].point, [-0.119, 51.501]);
  assert.equal(result[0].title, "Westminster Bridge");
  assert.deepEqual(result[0].closed, ["Westminster Bridge · Northbound"]);
  assert.equal(result[1].id, "long");
  assert.throws(
    () => reports(null as never, city.streets.bounds),
    /Unexpected TfL response/,
  );
});

test("hospital access uses the same closure-aware fastest paths as individual routes", () => {
  assert.ok(city.hospitals.length > 0);
  const { banned } = analyze(city, city.sample);
  const hospitals = city.hospitals.slice(0, 5);
  const results = city.net.access(
    city.sample.start.node,
    hospitals.map((h) => h.node),
    banned,
  );
  for (let i = 0; i < hospitals.length; i++) {
    const route = city.net.route(
      city.sample.start.node,
      hospitals[i].node,
      banned,
    );
    assert.ok(route, hospitals[i].name);
    assert.deepEqual(results[i], {
      seconds: route.seconds,
      meters: route.meters,
    });
    assert.ok(route.edges.every((id) => !banned.has(id)));
  }
});

test("TfL preview matches the named street near a junction and declines unrelated reports", () => {
  const point: [number, number] = [-0.123, 51.5009];
  const report = {
    id: "tim",
    title: "[A302] Westminster Bridge",
    point,
    category: "",
    severity: "",
    detail: "",
    update: "",
    updated: "",
    closed: [],
  };
  const match = city.matchReport(report);
  assert.ok(match);
  assert.equal(city.streets.edges[match.edge][2], "Westminster Bridge");
  assert.equal(city.matchReport({ ...report, title: "Parkway" }), undefined);
  assert.equal(
    city.matchReport({
      ...report,
      closed: ["PARKWAY (NW1) · Both directions"],
    }),
    undefined,
  );
});
