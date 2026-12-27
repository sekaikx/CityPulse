import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { parseEnv } from "node:util";

type Point = [number, number];
type Drive = { start: Point; end: Point };

function readKey(): string {
  const key = process.env.TOMTOM_API_KEY?.trim();
  if (key) return key;
  try {
    return (
      parseEnv(readFileSync(".env.local", "utf8")).TOMTOM_API_KEY?.trim() || ""
    );
  } catch {
    return "";
  }
}

// Match the extent of the bundled London street network. No waypoints or
// simulated restrictions are accepted by this independent traffic comparison.
function validPoint(p: unknown): p is Point {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    p[0] >= -0.5 &&
    p[0] <= 0.18 &&
    p[1] >= 51.35 &&
    p[1] <= 51.635
  );
}

function validDrive(input: unknown): input is Drive {
  if (!input || typeof input !== "object" || Object.keys(input).length !== 2)
    return false;
  const { start, end } = input as Drive;
  return (
    validPoint(start) &&
    validPoint(end) &&
    (start[0] !== end[0] || start[1] !== end[1])
  );
}

async function lookup(
  { start, end }: Drive,
  key: string,
  signal: AbortSignal,
  request: typeof fetch,
) {
  const points = [start, end].map(([lon, lat]) => `${lat},${lon}`).join(":");
  const url = new URL(
    `https://api.tomtom.com/routing/1/calculateRoute/${points}/json`,
  );
  url.search = new URLSearchParams({
    key,
    travelMode: "car",
    routeType: "fastest",
    traffic: "true",
    computeTravelTimeFor: "all",
    routeRepresentation: "summaryOnly",
  }).toString();
  const response = await request(url, { redirect: "error", signal });
  if (!response.ok) {
    // Provider errors can include the full request URL. Never relay or log it.
    await response.body?.cancel();
    if (response.status === 429)
      return {
        status: 429,
        body: { error: "TomTom rate limit reached. Try again later." },
      };
    return {
      status: 502,
      body: {
        error: [401, 403].includes(response.status)
          ? "TomTom rejected the server key. Check the key and restart WorldSignal."
          : "TomTom could not provide a driving estimate for these points.",
      },
    };
  }
  const result = await response.json().catch(() => null);
  const {
    travelTimeInSeconds: seconds,
    noTrafficTravelTimeInSeconds: freeFlow,
    lengthInMeters: meters,
  } = result?.routes?.[0]?.summary ?? {};
  if (
    ![seconds, freeFlow, meters].every((v) => Number.isSafeInteger(v) && v > 0)
  )
    return {
      status: 502,
      body: { error: "TomTom returned an incomplete driving estimate." },
    };
  return {
    status: 200,
    body: {
      seconds,
      freeFlow,
      meters,
      delay: Math.max(0, seconds - freeFlow),
      checked: Date.now(),
    },
  };
}

const loopback = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export function driveMiddleware(
  loadKey = readKey,
  request: typeof fetch = fetch,
) {
  let key: string | undefined;
  let calls: number[] = [];
  let active = 0;
  return async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    if (req.url !== "/api/drive") return next();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    const send = (status: number, data: object) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    const { host, origin } = req.headers;
    if (
      !loopback.has(req.socket.remoteAddress ?? "") ||
      !/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(host ?? "") ||
      req.headers["x-worldsignal"] !== "1" ||
      ((req.method === "POST" || origin !== undefined) &&
        origin !== "http://" + host)
    )
      return send(403, { error: "Use the local WorldSignal window." });
    key ??= loadKey();
    if (req.method === "GET") return send(200, { configured: !!key });
    if (
      req.method !== "POST" ||
      req.headers["content-type"]?.split(";")[0].trim() !== "application/json"
    )
      return send(400, { error: "Invalid request." });
    if (!key)
      return send(503, { error: "TomTom is not configured on this server." });

    let input: unknown;
    try {
      let raw = "";
      for await (const chunk of req) {
        if (Buffer.byteLength(raw) + chunk.length > 1024)
          return send(413, { error: "Request too large." });
        raw += chunk;
      }
      input = JSON.parse(raw);
    } catch {
      return send(400, { error: "Invalid request." });
    }
    if (!validDrive(input))
      return send(400, {
        error: "Choose two different points in central London.",
      });
    calls = calls.filter((t) => Date.now() - t < 60_000);
    if (calls.length >= 12 || active >= 2)
      return send(429, {
        error: "Too many requests. Please wait before retrying.",
      });
    calls.push(Date.now());
    active++;
    const controller = new AbortController();
    res.once("close", () => controller.abort());
    try {
      const result = await lookup(
        input,
        key,
        AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        request,
      );
      if (!res.destroyed) send(result.status, result.body);
    } catch {
      if (!res.destroyed)
        send(503, {
          error: "TomTom could not be reached in time. Try again later.",
        });
    } finally {
      active--;
    }
  };
}
