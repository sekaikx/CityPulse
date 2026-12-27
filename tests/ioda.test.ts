import test from "node:test";
import assert from "node:assert/strict";
import { iodaSignals, outages } from "../src/world/ioda.ts";

const now = 1_800_000_000_000;
const t = now / 1000;
const event = (
  location: string,
  start: number,
  duration: number,
  datasource = "bgp",
) => ({
  location,
  location_name: location.slice(-2),
  start,
  duration,
  datasource,
});

test("merges overlapping country detections and preserves separate intervals", () => {
  const result = iodaSignals(
    {
      type: "outages.events",
      data: [
        event("country/US", t - 7200, 3600),
        event("country/US", t - 5400, 3600, "ping"),
        event("country/US", t - 900, 300),
        event("country/DE", t - 1200, 600),
        event("asn/123", t - 100, 60),
        event("country/XX", t - 800000, 10),
      ],
    },
    now,
  );
  assert.equal(result.length, 3);
  const merged = result.find(
    (r) => r.country === "US" && r.time === (t - 1800) * 1000,
  )!;
  assert.ok(merged);
  assert.match(merged.detail, /2 data sources/);
  assert.equal(merged.metric, "1.5 h detected interval");
  assert.equal(merged.url, "https://ioda.inetintel.cc.gatech.edu/country/US");
  assert.equal(merged.point, undefined);
  assert.match(merged.detail, /does not establish/);
});

test("rejects invalid responses and clips intervals to the requested window", () => {
  assert.throws(() => iodaSignals({ error: "bad" }, now), /Unexpected/);
  const result = iodaSignals(
    {
      type: "outages.events",
      data: [
        event("country/GB", t - 700000, 800000),
        event("country/FR", t + 1, 100),
        event("country/CA", t - 100, -1),
        null,
        event("country/us", t - 100, 10),
      ],
    },
    now,
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].time, now);
  assert.equal(result[0].metric, "168.0 h detected interval");
});

test("fetches country-only seven-day window and propagates failure", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      const url = new URL(String(input));
      assert.equal(url.searchParams.get("entityType"), "country");
      assert.equal(
        Number(url.searchParams.get("until")) -
          Number(url.searchParams.get("from")),
        7 * 86400,
      );
      assert.ok(init?.signal);
      return new Response(
        JSON.stringify({
          type: "outages.events",
          data: [event("country/US", t - 600, 300)],
        }),
      );
    }) as typeof fetch;
    assert.equal((await outages(now, new AbortController().signal)).length, 1);
    globalThis.fetch = (async () =>
      new Response("", { status: 503 })) as typeof fetch;
    await assert.rejects(
      outages(now, new AbortController().signal),
      /unavailable/,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("widespread same-instrument timing spikes are excluded before grouping", () => {
  const raw = ["FR", "IT", "DE", "CA", "JP", "BR", "AR", "ZA", "NZ", "US"].map(
    (code) => event("country/" + code, t - 3600, 1800),
  );
  const rows = iodaSignals(
    {
      type: "outages.events",
      data: [
        ...raw,
        event("country/IT", t - 3600, 1200, "other"),
        event("country/FR", t - 7200, 1500),
      ],
    },
    now,
  );
  assert.deepEqual(
    rows.map((r) => r.country),
    ["IT", "FR"],
  );
});
