import {
  analyze,
  duration,
  km,
  road,
  type City,
  type Incident,
  type Plan,
  type Trip,
} from "./model.ts";
import { nearbyReports } from "./insights.ts";
import type { Point } from "./routing.ts";

const MAX_HASH = 12000;
const MAX_CUTS = 64;
const MAX_NAME = 120;
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );

function validPlan(city: City, value: unknown): value is Plan {
  if (!value || typeof value !== "object") return false;
  const p = value as Plan;
  const pin = (x: Plan["start"]) =>
    x &&
    typeof x.name === "string" &&
    x.name.trim().length > 0 &&
    x.name.length <= MAX_NAME &&
    Number.isSafeInteger(x.node) &&
    x.node >= 0 &&
    x.node < city.streets.nodes.length;
  return !!(
    pin(p.start) &&
    pin(p.end) &&
    Array.isArray(p.cuts) &&
    p.cuts.length <= MAX_CUTS &&
    p.cuts.every(
      (c) =>
        c &&
        Number.isSafeInteger(c.edge) &&
        c.edge >= 0 &&
        c.edge < city.streets.edges.length &&
        typeof c.whole === "boolean",
    )
  );
}

/** A self-contained snapshot. The network date prevents interpreting IDs against another dataset. */
export function tripHash(city: City, plan: Plan, backup?: number): string {
  if (backup !== undefined && backup !== 1 && backup !== 2)
    throw Error("Unknown backup.");
  if (!validPlan(city, plan)) throw Error("This trip cannot be shared.");
  const json = JSON.stringify({
    v: 1,
    backup,
    date: city.streets.date,
    plan: {
      start: { name: plan.start.name, node: plan.start.node },
      end: { name: plan.end.name, node: plan.end.node },
      cuts: plan.cuts.map((c) => ({ edge: c.edge, whole: c.whole })),
    },
  });
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const hash =
    "#trip=" +
    btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  if (hash.length > MAX_HASH) throw Error("This trip is too large to share.");
  return hash;
}

export function readTrip(
  city: City,
  hash: string,
): (Plan & { backup?: number }) | null {
  if (
    typeof hash !== "string" ||
    hash.length > MAX_HASH ||
    !/^#trip=[A-Za-z0-9_-]+$/.test(hash)
  )
    return null;
  try {
    const binary = atob(hash.slice(6).replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const decoded = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (
      decoded.v !== 1 ||
      (decoded.backup !== undefined &&
        decoded.backup !== 1 &&
        decoded.backup !== 2) ||
      decoded.date !== city.streets.date ||
      !validPlan(city, decoded.plan)
    )
      return null;
    const p: Plan = decoded.plan;
    return {
      ...(decoded.backup ? { backup: decoded.backup } : {}),
      start: { name: p.start.name, node: p.start.node },
      end: { name: p.end.name, node: p.end.node },
      cuts: p.cuts.map((c) => ({ edge: c.edge, whole: c.whole })),
    };
  } catch {
    return null;
  }
}

function diagram(
  city: City,
  plan: Plan,
  before: Trip | null,
  after: Trip | null,
): string {
  const points = [
    ...(before?.points || []),
    ...(after?.points || []),
    city.streets.nodes[plan.start.node],
    city.streets.nodes[plan.end.node],
  ];
  const meanLat = points.reduce((s, p) => s + p[1], 0) / points.length;
  const cos = Math.cos((meanLat * Math.PI) / 180);
  const { minX, maxX, minY, maxY } = points.reduce(
    (b, p) => ({
      minX: Math.min(b.minX, p[0] * cos),
      maxX: Math.max(b.maxX, p[0] * cos),
      minY: Math.min(b.minY, -p[1]),
      maxY: Math.max(b.maxY, -p[1]),
    }),
    { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
  );
  const scale = Math.min(
    684 / Math.max(maxX - minX, 0.0001),
    284 / Math.max(maxY - minY, 0.0001),
  );
  const xy = (p: Point): Point => [
    380 + (p[0] * cos - (minX + maxX) / 2) * scale,
    180 + (-p[1] - (minY + maxY) / 2) * scale,
  ];
  const line = (trip: Trip | null, color: string, dash = "") =>
    trip?.points.length
      ? `<polyline points="${trip.points
          .map((p) =>
            xy(p)
              .map((n) => n.toFixed(1))
              .join(","),
          )
          .join(
            " ",
          )}" fill="none" stroke="${color}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" ${dash ? 'stroke-dasharray="7 6"' : ""}/>`
      : "";
  const marker = (p: Point, label: string, color: string) => {
    const [x, y] = xy(p);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10" fill="${color}" stroke="white" stroke-width="2"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="white" font-size="12" font-weight="bold">${label}</text>`;
  };
  const cuts = plan.cuts
    .map((c) => {
      const [a, b] = city.streets.edges[c.edge];
      const p = city.streets.nodes[a],
        q = city.streets.nodes[b];
      const [x, y] = xy([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
      return `<path d="M ${x - 5} ${y - 5} l 10 10 m 0 -10 l -10 10" stroke="#b34328" stroke-width="3" stroke-linecap="round"/>`;
    })
    .join("");
  const labels: string[] = [];
  const occupied: { x: number; y: number; w: number }[] = [];
  const labelTrip = after || before;
  const seen = new Set<string>();
  if (labelTrip) {
    for (let i = 0; i < labelTrip.edges.length && labels.length < 8; i++) {
      const name = city.streets.edges[labelTrip.edges[i]][2];
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const a = labelTrip.points[i],
        b = labelTrip.points[i + 1];
      if (!a || !b) continue;
      const [x, y] = xy([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      const text = name.length > 24 ? name.slice(0, 23) + "…" : name;
      const w = text.length * 6.5;
      const lx = Math.max(w / 2 + 5, Math.min(755 - w / 2, x)),
        ly = Math.max(18, Math.min(320, y - 11));
      if (
        occupied.some(
          (p) =>
            Math.abs(p.x - lx) < (p.w + w) / 2 + 8 && Math.abs(p.y - ly) < 19,
        )
      )
        continue;
      occupied.push({ x: lx, y: ly, w });
      labels.push(
        `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="11" fill="#173746" stroke="#f3f7f6" stroke-width="3" paint-order="stroke">${escape(text)}</text>`,
      );
    }
  }
  return `<svg viewBox="0 0 760 360" role="img" aria-label="Route diagram showing the baseline, revised route and selected closures" xmlns="http://www.w3.org/2000/svg">
    <defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#dfe7e8" stroke-width="1"/></pattern></defs>
    <rect width="760" height="360" fill="#f3f7f6"/><rect width="760" height="360" fill="url(#grid)"/>
    ${line(before, "#748b9c", "dash")}${line(after, "#007c72")}${cuts}${labels.join("")}
    ${marker(city.streets.nodes[plan.start.node], "A", "#173746")}${marker(city.streets.nodes[plan.end.node], "B", "#173746")}
    <text x="18" y="340" font-size="11" fill="#506570">Route diagram · north up · not to scale</text></svg>`;
}

export function reportHTML(
  city: City,
  plan: Plan,
  feed: { items: Incident[]; checked: number; error: boolean },
  option?: Trip,
  speeds: {
    reading: import("./traffic.ts").SpeedReading;
    meters: number;
  }[] = [],
): string {
  if (!validPlan(city, plan)) throw Error("This trip cannot be exported.");
  const { before, after: fastest } = analyze(city, plan);
  const after = option || fastest;
  const snapshot = speeds.filter(
    ({ reading: r }) => Date.now() - r.observed <= 900000,
  );
  const metric = (t: Trip | null) =>
    t ? `${duration(t.seconds)} · ${km(t.meters)}` : "No route available";
  const delta = before && after ? after.seconds - before.seconds : null;
  const changes =
    delta === null
      ? "Comparison unavailable"
      : delta === 0
        ? "No change in estimated time"
        : `${duration(Math.abs(delta))} ${delta > 0 ? "longer" : "shorter"}`;
  const names = (t: Trip | null) => {
    if (!t) return "No route available";
    const list: string[] = [];
    for (const id of t.edges) {
      const name = road(city, id);
      if (name !== list[list.length - 1]) list.push(name);
    }
    return list.length
      ? list.map(escape).join(" → ")
      : "Start and destination coincide";
  };
  const nearby = after ? nearbyReports(feed.items, after) : [];
  const checked =
    Number.isFinite(feed.checked) && feed.checked > 0
      ? new Date(feed.checked)
      : null;
  const checkedText =
    checked && !isNaN(checked.getTime()) ? checked.toISOString() : "Never";
  const closures = plan.cuts.length
    ? plan.cuts
        .map(
          (c) =>
            `<li>${escape(road(city, c.edge))} — ${c.whole ? "named section" : "selected segment"}</li>`,
        )
        .join("")
    : "<li>No selected closures</li>";
  const incidents = nearby.length
    ? nearby
        .map(
          ({
            incident,
            meters,
          }) => `<li><strong>${escape(incident.title)}</strong> · ${Math.round(meters)} m from route
    <div>${escape(incident.category)}${incident.severity ? " · " + escape(incident.severity) : ""}</div>
    ${incident.update ? `<p>${escape(incident.update)}</p>` : incident.detail ? `<p>${escape(incident.detail)}</p>` : ""}</li>`,
        )
        .join("")
    : "<li>No nearby reports in the available feed.</li>";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>WorldSignal trip report</title><style>
  *{box-sizing:border-box}body{margin:0;background:#eef3f3;color:#173746;font:15px/1.55 system-ui,sans-serif}main{max-width:850px;margin:24px auto;padding:32px;background:white;border:1px solid #dce5e5;border-radius:12px}header{border-bottom:3px solid #007c72;padding-bottom:16px}.brand{font-weight:800;letter-spacing:.12em;color:#007c72;font-size:13px}h1{font-size:30px;line-height:1.2;margin:8px 0;overflow-wrap:anywhere}h2{font-size:19px;margin:24px 0 8px}p{margin:6px 0}small,.muted{color:#526775}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}.card{padding:12px;border:1px solid #dce5e5;border-radius:8px}.card strong{display:block;font-size:17px}.map{border:1px solid #dce5e5;border-radius:8px;overflow:hidden}.map svg{display:block;width:100%}.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:12px;margin:8px 0}.swatch{display:inline-block;width:18px;border-top:3px solid;vertical-align:middle;margin-right:5px}li{margin:6px 0;overflow-wrap:anywhere}section{break-inside:avoid}footer{border-top:1px solid #dce5e5;margin-top:22px;padding-top:12px;font-size:12px;color:#526775}.names{overflow-wrap:anywhere}@media(max-width:560px){main{margin:0;padding:16px}.metrics{grid-template-columns:1fr}}@media print{body{background:white}main{border:0;margin:0;padding:0;max-width:none}.card,.map{print-color-adjust:exact}a{color:inherit}}
  </style></head><body><main><header><div class="brand">WORLDSIGNAL / TRIP REPORT</div>
  <h1>${escape(plan.start.name)} → ${escape(plan.end.name)}</h1><div class="muted">${city.streets.bounds[0] > 20 ? "Helsinki" : "London"} · Generated ${escape(new Date().toISOString())}</div></header>
  <div class="metrics"><div class="card"><small>Baseline</small><strong>${escape(metric(before))}</strong></div>
  <div class="card"><small>${option ? "Selected backup" : "With selected closures"}</small><strong>${escape(metric(after))}</strong></div>
  <div class="card"><small>Time change</small><strong>${escape(changes)}</strong></div></div>
  <div class="map">${diagram(city, plan, before, after)}</div>
  <div class="legend"><span><i class="swatch" style="border-color:#748b9c;border-top-style:dashed"></i>Baseline</span><span><i class="swatch" style="border-color:#007c72"></i>Revised</span><span>× Closure</span><span>A Start · B Destination</span></div>
  <section><h2>Street directions</h2><p class="names"><strong>Baseline</strong> · ${names(before)}</p><p class="names"><strong>Revised</strong> · ${names(after)}</p></section>
  <section><h2>Selected closures</h2><ul>${closures}</ul></section>
  ${city.streets.bounds[0] > 20 ? `<section><h2>Nearby speed readings</h2><p>Fintraffic / Digitraffic · CC BY 4.0. Five-minute means at export, matched by distance and direction. Sensors may be on parallel roads. These readings do not change trip estimates.</p><ul>${snapshot.map(({ reading: r, meters }) => `<li>${escape(r.name)} · ${escape(r.direction)} · ${Math.round(r.kmh)} km/h · ${Math.round(meters)} m from route · ${new Date(r.observed).toISOString()}</li>`).join("") || "<li>No recent matching observations.</li>"}</ul></section>` : `<section><h2>Nearby TfL reports</h2><p class="muted">Within 250 m of the revised route. Checked ${escape(checkedText)}.${feed.error ? " The latest check failed; any reports shown may be stale." : ""}</p><ul>${incidents}</ul></section>`}
  <footer>Travel times use static road speeds and exclude traffic, signals and turn restrictions. Reports are informational and do not automatically close roads. Map data © OpenStreetMap contributors, ODbL. Network snapshot ${escape(city.streets.date)}.</footer>
  </main></body></html>`;
}
