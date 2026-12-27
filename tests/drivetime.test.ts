import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import { driveMiddleware } from "../server/drivetime.ts";

const trip = { start: [-0.145, 51.495], end: [-0.113, 51.503] };
const summary = {
  travelTimeInSeconds: 650,
  noTrafficTravelTimeInSeconds: 540,
  lengthInMeters: 4612,
  trafficDelayInSeconds: 30,
};
const fakeKey = "mock-only&foo=bar";
const good = () => Response.json({ routes: [{ summary }] });

// Exercise Connect over loopback. Inject both dependencies so these tests
// never read account credentials or contact TomTom.
async function fixture(t: TestContext, provider: typeof fetch, key = fakeKey) {
  const handler = driveMiddleware(() => key, provider);
  const server = createServer((req, res) => {
    void handler(req, res, () => {
      res.writeHead(404).end();
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const origin = "http://127.0.0.1:" + addr.port;
  return async (
    body?: unknown,
    headers: Record<string, string> = {},
    path = "/api/drive",
  ) => {
    const response = await fetch(origin + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "X-WorldSignal": "1",
        origin,
        "Content-Type": "application/json",
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    if (response.status !== 404)
      assert.equal(response.headers.get("cache-control"), "no-store");
    const raw = await response.text();
    assert.ok(!raw.includes("mock-only"));
    return { status: response.status, data: raw && JSON.parse(raw) };
  };
}

test("GET is local, one POST requests a traffic-aware car summary and returns only the comparison", async (t) => {
  const calls: URL[] = [];
  const send = await fixture(t, async (input, options) => {
    calls.push(new URL(String(input)));
    assert.equal(options?.redirect, "error");
    assert.ok(options?.signal instanceof AbortSignal);
    return good();
  });
  assert.equal((await send(undefined, {}, "/other")).status, 404);
  assert.deepEqual(await send(), { status: 200, data: { configured: true } });
  assert.equal(calls.length, 0);
  const start = Date.now();
  const { status, data } = await send(trip);
  assert.equal(status, 200);
  assert.equal(calls.length, 1);
  const url = calls[0];
  assert.equal(url.origin, "https://api.tomtom.com");
  assert.equal(
    url.pathname,
    "/routing/1/calculateRoute/51.495,-0.145:51.503,-0.113/json",
  );
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    key: fakeKey,
    traffic: "true",
    computeTravelTimeFor: "all",
    routeRepresentation: "summaryOnly",
    travelMode: "car",
    routeType: "fastest",
  });
  assert.ok(data.checked >= start && data.checked <= Date.now());
  assert.deepEqual(data, {
    seconds: 650,
    freeFlow: 540,
    meters: 4612,
    delay: 110,
    checked: data.checked,
  });
});

test("missing key, untrusted callers and invalid London pairs cost zero requests", async (t) => {
  let calls = 0;
  const provider = async () => {
    calls++;
    return good();
  };
  const off = await fixture(t, provider, "");
  assert.deepEqual((await off()).data, { configured: false });
  assert.equal((await off(trip)).status, 503);
  const send = await fixture(t, provider);
  assert.equal(
    (await send(trip, { origin: "https://other.example" })).status,
    403,
  );
  assert.equal((await send(undefined, { "X-WorldSignal": "" })).status, 403);
  assert.equal(
    (await send(trip, { "Content-Type": "text/plain" })).status,
    400,
  );
  for (const body of [
    "{",
    null,
    {},
    { ...trip, end: trip.start },
    { ...trip, cuts: [] },
    { ...trip, start: [51.495, -0.145] },
    { ...trip, end: [0.5, 51.5] },
    { ...trip, end: ["-0.13", 51.5] },
    { ...trip, end: [-0.13, 51.5, 1] },
  ])
    assert.equal((await send(body)).status, 400);
  assert.equal((await send(" ".repeat(1100))).status, 413);
  assert.equal(calls, 0);
});

test("upstream errors and incomplete summaries yield safe generic messages", async (t) => {
  const replies = [
    () => new Response(fakeKey, { status: 401 }),
    () => new Response(fakeKey, { status: 429 }),
    () => new Response(fakeKey, { status: 500 }),
    () => new Response(fakeKey),
    () => Response.json({ routes: [] }),
    () =>
      Response.json({
        routes: [
          { summary: { ...summary, noTrafficTravelTimeInSeconds: null } },
        ],
      }),
    () => {
      throw Error(fakeKey);
    },
  ];
  const send = await fixture(t, async () => replies.shift()!());
  for (const status of [502, 429, 502, 502, 502, 502, 503]) {
    const result = await send(trip);
    assert.equal(result.status, status);
    assert.deepEqual(Object.keys(result.data), ["error"]);
  }
});

test("budget caps provider requests without blocking configuration checks", async (t) => {
  let calls = 0;
  const send = await fixture(t, async () => {
    calls++;
    return good();
  });
  for (let i = 0; i < 12; i++) assert.equal((await send(trip)).status, 200);
  assert.equal((await send(trip)).status, 429);
  assert.equal(calls, 12);
  assert.equal((await send()).status, 200);
});
