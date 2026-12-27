import test from "node:test";
import assert from "node:assert/strict";
import { parseSpeeds, routeSpeeds, type SpeedReading } from "../src/traffic.ts";
import type { Trip } from "../src/model.ts";

const now = Date.parse("2026-12-27T19:00:00Z");
const feature = {
  id: 1,
  geometry: { type: "Point", coordinates: [24.6, 60.2, 30] },
  properties: {
    id: 1,
    name: "Station",
    bearing: 90,
    collectionStatus: "GATHERING",
  },
};
const sensor = {
  name: "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA1",
  unit: "km/h",
  value: 72,
  measuredTime: "2026-12-27T18:59:00Z",
};
const bounds: [number, number, number, number] = [24, 60, 25, 61];

test("joins fresh five-minute directional mean speeds and excludes invalid data", () => {
  const metadata = {
    features: [
      feature,
      {
        ...feature,
        properties: {
          ...feature.properties,
          id: 2,
          collectionStatus: "REMOVED_TEMPORARILY",
        },
      },
    ],
  };
  const data = {
    stations: [
      {
        id: 1,
        sensorValues: [
          sensor,
          { ...sensor, name: "KESKINOPEUS_5MIN_LIUKUVA_SUUNTA2", value: 65 },
          { ...sensor, name: "KESKINOPEUS_60MIN_KIINTEA_SUUNTA1", value: 100 },
          {
            ...sensor,
            name: "KESKINOPEUS_5MIN_KIINTEA_SUUNTA1_VVAPAAS1",
            unit: "***",
          },
          { ...sensor, measuredTime: "2026-12-27T18:20:00Z" },
          { ...sensor, value: 999 },
        ],
      },
      { id: 2, sensorValues: [sensor] },
    ],
  };
  const readings = parseSpeeds(metadata, data, bounds, now);
  assert.equal(readings.length, 2);
  assert.deepEqual(
    readings.map((r) => [r.id, r.kmh, r.bearing]),
    [
      ["1:1", 72, 90],
      ["1:2", 65, 270],
    ],
  );
  assert.equal(parseSpeeds(metadata, data, [0, 0, 1, 1], now).length, 0);
  assert.throws(() => parseSpeeds({}, data, bounds, now), /Unexpected/);
});

test("route matching requires proximity and compatible travel direction", () => {
  const trip: Trip = {
    points: [
      [24.59, 60.2],
      [24.61, 60.2],
    ],
    edges: [],
    meters: 1000,
    seconds: 100,
  };
  const reading: SpeedReading = {
    id: "1",
    name: "Station",
    point: [24.6, 60.2],
    kmh: 72,
    direction: "Direction 1",
    observed: now,
    bearing: 90,
  };
  const matches = routeSpeeds(trip, [
    reading,
    { ...reading, id: "reverse", bearing: 270 },
    { ...reading, id: "far", point: [24.6, 60.202] },
    { ...reading, id: "unknown", bearing: undefined },
  ]);
  assert.deepEqual(
    matches.map((m) => m.reading.id),
    ["1"],
  );
  assert.ok(matches[0].meters < 1);
  assert.equal(
    routeSpeeds({ ...trip, points: [...trip.points].reverse() }, [reading])
      .length,
    0,
  );
});
