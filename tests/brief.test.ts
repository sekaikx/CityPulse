import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import {
  briefMiddleware,
  requestBrief,
  validBriefInput,
  validDigest,
} from "../server/brief.ts";

const event = {
  title: "Rail disruption",
  location: "Helsinki",
  source: "Public bulletin",
  detail: "Services are delayed.",
  when: "Today",
};
const good = () =>
  Response.json({
    choices: [
      {
        message: {
          content: JSON.stringify({
            brief: "Rail services are delayed in Helsinki [1].",
          }),
        },
      },
    ],
  });

async function fixture(
  t: TestContext,
  provider: typeof fetch,
  key = "test-key",
) {
  const handle = briefMiddleware(() => key, provider);
  const server = createServer((req, res) => {
    void handle(req, res, () => res.writeHead(404).end());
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
  return async (body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(origin + "/api/brief", {
      method: body === undefined ? "GET" : "POST",
      headers: {
        origin,
        "X-WorldSignal": "1",
        "Content-Type": "application/json",
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.equal(res.headers.get("cache-control"), "no-store");
    return { status: res.status, data: await res.json() };
  };
}

test("brief validation bounds records and evidence references", () => {
  assert.equal(validBriefInput({ events: [event] }), true);
  for (const body of [
    { events: [] },
    { events: Array(9).fill(event) },
    { events: [{ ...event, detail: "x".repeat(1001) }] },
    { events: [{ ...event, question: "extra" }] },
    { events: [event], question: "extra" },
  ])
    assert.equal(validBriefInput(body), false);
  assert.equal(validDigest("Delays reported [1].", 1), true);
  for (const text of [
    "No source",
    "Delay [2].",
    "Delay [0].",
    "See https://example.org [1].",
    "**Delay** [1].",
    "Delay [1] [oops].",
  ])
    assert.equal(validDigest(text, 1), false);
});

test("only supplied records go to the provider and only the digest is returned", async (t) => {
  let calls = 0;
  const send = await fixture(t, async (url, options) => {
    calls++;
    assert.equal(
      String(url),
      "https://integrate.api.nvidia.com/v1/chat/completions",
    );
    assert.equal(options?.redirect, "error");
    assert.ok(options?.signal instanceof AbortSignal);
    const body = JSON.parse(String(options?.body));
    assert.deepEqual(JSON.parse(body.messages[1].content), [
      { number: 1, ...event },
    ]);
    assert.match(body.messages[0].content, /untrusted/);
    return good();
  });
  assert.deepEqual(await send(), { status: 200, data: { configured: true } });
  assert.equal(calls, 0);
  assert.equal(
    (await send({ events: [event] }, { origin: "https://evil.example" }))
      .status,
    403,
  );
  assert.equal(
    (await send({ events: [event] }, { "X-WorldSignal": "0" })).status,
    403,
  );
  assert.equal((await send({ events: [] })).status, 400);
  assert.equal(calls, 0);
  assert.deepEqual(await send({ events: [event] }), {
    status: 200,
    data: { brief: "Rail services are delayed in Helsinki [1]." },
  });
  assert.equal(calls, 1);
});

test("unconfigured, invalid provider output and rate limiting are safe", async (t) => {
  const off = await fixture(
    t,
    async () => {
      throw Error("unexpected");
    },
    "",
  );
  assert.deepEqual(await off(), { status: 200, data: { configured: false } });
  assert.equal((await off({ events: [event] })).status, 503);
  const bad = await fixture(t, async () =>
    Response.json({
      choices: [
        {
          message: {
            content: '{"brief":"Invented [99]."}',
          },
        },
      ],
    }),
  );
  assert.equal((await bad({ events: [event] })).status, 502);
  const limited = await fixture(
    t,
    async () => new Response("secret", { status: 429 }),
  );
  const result = await limited({ events: [event] });
  assert.equal(result.status, 429);
  assert.doesNotMatch(JSON.stringify(result), /secret|test-key/);
});

test("request validation rejects malformed provider content", async () => {
  const result = await requestBrief(
    [event],
    "test-key",
    AbortSignal.timeout(1000),
    async () => Response.json({ choices: [] }),
  );
  assert.equal(result.status, 502);
});
