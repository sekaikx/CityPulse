import test from "node:test";
import assert from "node:assert/strict";
import {
  parseFeed,
  merge,
  safeUrl,
  distance,
  day,
} from "../src/world/feeds.ts";

const now = Date.parse("2026-12-27T12:00:00Z");
const us = {
  id: "us1",
  geometry: { coordinates: [179.9, 10, 12] },
  properties: {
    mag: 5.2,
    place: "Pacific",
    time: now - 120000,
    type: "earthquake",
    status: "reviewed",
  },
};
const em = {
  geometry: { coordinates: [-179.9, 10, 12] },
  properties: {
    unid: "em1",
    mag: 5.3,
    flynn_region: "Pacific",
    time: "2026-12-27T11:58:20Z",
    evtype: "ke",
  },
};

test("earthquake duplicates retain USGS attribution and link the EMSC report", () => {
  const a = parseFeed(
    "USGS",
    {
      features: [
        us,
        { ...us, id: "small", properties: { ...us.properties, mag: 3 } },
      ],
    },
    now,
  );
  const b = parseFeed(
    "EMSC",
    {
      features: [
        em,
        {
          ...em,
          properties: {
            ...em.properties,
            unid: "em2",
            time: "2026-12-26T11:58:20Z",
          },
        },
      ],
    },
    now,
  );
  const merged = merge([...a, ...b]);
  assert.equal(a.length, 1);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].source, "USGS");
  assert.equal(merged[0].links?.[0].source, "EMSC");
  assert.match(merged[0].links![0].url, /em1/);
  assert.equal(merged[1].source, "EMSC");
  assert.equal(a[0].links, undefined);
});

test("EONET uses the latest valid observation and polygon centroid in UTC", () => {
  const events = [
    {
      id: "E1",
      title: "Fire",
      categories: [{ id: "wildfires", title: "Wildfires" }],
      geometry: [
        { type: "Point", coordinates: [10, 20], date: "2026-12-26T10:00:00Z" },
        {
          type: "Polygon",
          coordinates: [
            [
              [10, 20],
              [12, 20],
              [12, 22],
              [10, 22],
              [10, 20],
            ],
          ],
          date: "2026-12-27T10:00:00",
        },
        { type: "Point", coordinates: [100, 40], date: "2026-12-28T10:00:00Z" },
      ],
    },
  ];
  const [report] = parseFeed("EONET", { events }, now);
  assert.equal(report.kind, "Fire");
  assert.equal(report.time, Date.parse("2026-12-27T10:00:00Z"));
  assert.deepEqual(report.point, [11, 21]);
  assert.equal(report.track?.length, 2);
  assert.match(report.detail, /Approximate centre/);
  assert.deepEqual(
    parseFeed(
      "EONET",
      { events: [{ ...events[0], closed: "2026-12-27" }] },
      now,
    ),
    [],
  );
});

test("GDACS preserves country attribution and report link for a hazard", () => {
  const row = {
    geometry: { type: "Point", coordinates: [90, 24] },
    properties: {
      eventid: 123,
      eventtype: "FL",
      name: "Flood",
      country: "Bangladesh",
      affectedcountries: [{ iso2: "BD" }, { iso2: "IN" }, { iso2: "BD" }],
      datemodified: "2026-12-27T09:00:00",
      alertlevel: "Orange",
      severitydata: { severitytext: "Flood warning" },
    },
  };
  const [report] = parseFeed("GDACS", { features: [row] }, now);
  assert.equal(report.kind, "Flood");
  assert.equal(report.country, "BD");
  assert.deepEqual(report.countries, ["BD", "IN"]);
  assert.equal(report.time, Date.parse("2026-12-27T09:00:00Z"));
  assert.equal(report.metric, "Orange alert");
  assert.match(report.url, /eventid=123&eventtype=FL/);
});

test("URL safety, feed validation and great-circle kilometres", () => {
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("https://user:pass@example.com/"), "");
  assert.equal(safeUrl("http://example.com/"), "");
  assert.equal(safeUrl("https://example.com/"), "https://example.com/");
  assert.throws(() => parseFeed("USGS", {}, now), /Unsupported feed/);
  assert.deepEqual(
    parseFeed(
      "USGS",
      {
        features: [
          { ...us, properties: { ...us.properties, time: now - 8 * day } },
        ],
      },
      now,
    ),
    [],
  );
  assert.equal(distance([0, 0], [0, 0]), 0);
  assert.ok(Math.abs(distance([179, 0], [-179, 0]) - 222.39) < 0.1);
});
