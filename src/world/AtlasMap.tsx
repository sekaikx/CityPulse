import { memo, useEffect, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { lands, position, xy } from "./atlas";
import type { Signal, Point, Kind } from "./types";
export const colors: Record<Kind, string> = {
  Earthquake: "#ffa55d",
  Internet: "#7acaff",
  Fire: "#ff7566",
  Storm: "#bf9cff",
  Flood: "#5adccb",
  Volcano: "#f9d864",
  Other: "#dedfcd",
};
const labels: [string, number, number][] = [
  ["NORTH AMERICA", -105, 53],
  ["SOUTH AMERICA", -60, -16],
  ["AFRICA", 18, 7],
  ["EUROPE", 15, 53],
  ["ASIA", 93, 51],
  ["OCEANIA", 136, -25],
];
const Land = memo(function Land({
  country,
  watch,
}: {
  country: string;
  watch: string[];
}) {
  return (
    <g>
      {lands.map(({ code, name, d }) => (
        <path
          key={code}
          data-code={code}
          d={d || ""}
          className={
            "country " +
            (country === code
              ? "chosenLand"
              : watch.includes(code)
                ? "watchedLand"
                : "")
          }
          vectorEffect="non-scaling-stroke"
        >
          <title>{name} · Filter reports</title>
        </path>
      ))}
    </g>
  );
});
type Props = {
  rows: Signal[];
  selected?: Signal;
  country: string;
  watch: string[];
  open: (s: Signal) => void;
  filter: (code: string) => void;
  focus?: { point: Point; zoom: number };
};
export default function AtlasMap({
  rows,
  selected,
  country,
  watch,
  open,
  filter,
  focus,
}: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, resize] = useState([1000, 530]);
  const [hover, highlight] = useState<string>();
  const [cursor, coords] = useState("");
  const [view, setView] = useState({ x: 500, y: 222, z: 1 });
  const [w, h] = size;
  const base = Math.min(w / 1020, h / 448);
  const scale = base * view.z;
  function move(x: number, y: number, z: number) {
    const limit = (n: number, max: number, space: number) =>
      space >= max / 2 ? max / 2 : Math.min(max - space, Math.max(space, n));
    setView({
      x: limit(x, 1000, w / (2 * base * z)),
      y: z === 1 ? 222 : limit(y, 500, h / (2 * base * z)),
      z,
    });
  }
  function zoom(k: number, px = w / 2, py = h / 2) {
    const z = Math.min(22, Math.max(1, k * view.z));
    move(
      view.x + (px - w / 2) * (1 / scale - 1 / (z * base)),
      view.y + (py - h / 2) * (1 / scale - 1 / (z * base)),
      z,
    );
  }
  useEffect(() => {
    const obs = new ResizeObserver(([v]) =>
      resize([v.contentRect.width, v.contentRect.height]),
    );
    obs.observe(ref.current!);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    if (focus) {
      const [x, y] = xy(focus.point);
      move(x, y, focus.zoom);
    } else move(500, 222, 1);
  }, [focus]);
  const drag = useRef<
    | {
        x: number;
        y: number;
        startX: number;
        startY: number;
        target: Element;
        id: number;
      }
    | undefined
  >(undefined);
  const markers = rows.flatMap((r) => {
    const p = position(r);
    return p ? [{ r, p: xy(p) }] : [];
  });
  const groups = new Map<string, typeof markers>();
  for (const m of markers) {
    const key = m.r.kind === "Internet" ? m.r.country! : m.r.id;
    const g = groups.get(key) || [];
    g.push(m);
    groups.set(key, g);
  }
  const pins = Array.from(groups.values())
    .map((group) => ({
      ...(group.find((m) => m.r.id === selected?.id) || group[0]),
      count: group.length,
    }))
    .sort(
      (a, b) =>
        Number(a.r.id === selected?.id) - Number(b.r.id === selected?.id),
    );
  const over = pins.find((m) => m.r.id === hover);
  const screen = ([x, y]: Point) => [
    w / 2 + (x - view.x) * scale,
    h / 2 + (y - view.y) * scale,
  ];
  const [tx, ty] = over ? screen(over.p) : [0, 0];
  return (
    <div className="atlas">
      <svg
        aria-label="World event map"
        ref={ref}
        className="atlasSvg"
        width="100%"
        height="100%"
        onWheel={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          zoom(
            Math.exp(Math.max(-0.45, Math.min(0.45, -e.deltaY * 0.002))),
            e.clientX - r.left,
            e.clientY - r.top,
          );
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            startX: view.x,
            startY: view.y,
            target: e.target as Element,
            id: e.pointerId,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d && d.id === e.pointerId) {
            move(
              d.startX - (e.clientX - d.x) / scale,
              d.startY - (e.clientY - d.y) / scale,
              view.z,
            );
            highlight(undefined);
            return;
          }
          const b = e.currentTarget.getBoundingClientRect();
          const x =
              ((e.clientX - b.left - w / 2) / scale + view.x - 500) * 0.36,
            y = -((e.clientY - b.top - h / 2) / scale + view.y - 250) * 0.36;
          coords(
            Math.abs(y) <= 90 && Math.abs(x) <= 180
              ? Math.abs(y).toFixed(2) +
                  "° " +
                  (y > 0 ? "N" : "S") +
                  "  " +
                  Math.abs(x).toFixed(2) +
                  "° " +
                  (x > 0 ? "E" : "W")
              : "",
          );
        }}
        onPointerCancel={() => {
          drag.current = undefined;
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = undefined;
          if (
            !d ||
            d.id !== e.pointerId ||
            Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6
          )
            return;
          const mark = d.target
              .closest("[data-event]")
              ?.getAttribute("data-event"),
            code = d.target.closest("[data-code]")?.getAttribute("data-code");
          const row = rows.find((r) => r.id === mark);
          highlight(undefined);
          if (row) open(row);
          else if (code) filter(country === code ? "" : code);
        }}
        onPointerLeave={() => {
          coords("");
          highlight(undefined);
        }}
      >
        <defs>
          <pattern
            id="graticule"
            width={1000 / 12}
            height={1000 / 12}
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 0 84 V 0 H 84"
              fill="none"
              stroke="#262e36"
              strokeWidth={1 / scale}
            />
          </pattern>
          <pattern
            id="grain"
            width={4 / scale}
            height={4 / scale}
            patternUnits="userSpaceOnUse"
          >
            <rect width="100%" height="100%" fill="#292f35" />
            <circle
              r={0.68 / scale}
              fill="#41474b"
              cx={2 / scale}
              cy={2 / scale}
            />
          </pattern>
        </defs>
        <g
          transform={
            "translate(" +
            w / 2 +
            " " +
            h / 2 +
            ") scale(" +
            scale +
            ") translate(" +
            -view.x +
            " " +
            -view.y +
            ")"
          }
        >
          <rect width="1000" height="500" fill="url(#graticule)" />
          <Land country={country} watch={watch} />
          {view.z < 2 &&
            labels.map(([s, x, y]) => (
              <text
                key={s}
                x={xy([x, y])[0]}
                y={xy([x, y])[1]}
                className="continent"
                fontSize={Math.max(8, 10 / scale)}
                textAnchor="middle"
              >
                {s}
              </text>
            ))}
          {view.z >= 2 &&
            lands.map((l) => {
              const [x, y] = xy(l.center);
              const [[a, b], [c, d]] = l.bounds;
              return (
                (c - a) * scale > 40 &&
                (d - b) * scale > 16 && (
                  <text
                    key={l.code}
                    x={x}
                    y={y - 14 / scale}
                    className="continent"
                    fontSize={10 / scale}
                    textAnchor="middle"
                  >
                    {l.name}
                  </text>
                )
              );
            })}
          {selected?.track?.map((p, i, track) => {
            const prev = track[i - 1];
            if (!prev || Math.abs(p[0] - prev[0]) > 180) return null;
            return (
              <line
                key={i}
                x1={xy(prev)[0]}
                y1={xy(prev)[1]}
                x2={xy(p)[0]}
                y2={xy(p)[1]}
                stroke={colors[selected.kind]}
                strokeWidth={2 / scale}
                strokeDasharray={4 / scale}
              />
            );
          })}
          {pins.map(({ r, p, count }) => {
            const hot = selected?.id === r.id || hover === r.id;
            const color = colors[r.kind],
              net = r.kind === "Internet",
              radius = hot
                ? 6
                : w < 550
                  ? 3
                  : r.magnitude && r.magnitude >= 5.5
                    ? 5
                    : 3.8;
            return (
              <g
                data-event={r.id}
                key={r.id}
                transform={
                  "translate(" + p.join(" ") + ") scale(" + 1 / scale + ")"
                }
                className="worldMark"
                onPointerEnter={() => highlight(r.id)}
                onPointerLeave={() => highlight(undefined)}
              >
                <circle
                  r={hot ? 17 : radius * 2.45}
                  fill={color}
                  fillOpacity={hot ? 0.22 : 0.13}
                  stroke={color}
                  strokeOpacity={hot ? 1 : 0.38}
                />
                {net ? (
                  <rect
                    x={-radius}
                    y={-radius}
                    width={2 * radius}
                    height={2 * radius}
                    fill={color}
                    transform="rotate(45)"
                    stroke="#091019"
                  />
                ) : (
                  <circle
                    r={radius}
                    fill={color}
                    stroke="#141519"
                    strokeWidth={1}
                  />
                )}
                {count > 1 && view.z > 2 && (
                  <text x={9} y={-7} fill="#eee" fontSize={11}>
                    {count}
                  </text>
                )}
                {hot && (
                  <circle r="11" fill="none" stroke="#fff" strokeWidth="1.4" />
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {over && (
        <div
          className="mapTip"
          style={{
            left: Math.max(4, Math.min(w - 223, tx - 100)),
            top: ty < 100 ? ty + 22 : ty - 90,
          }}
        >
          <b>{over.r.kind === "Internet" ? over.r.location : over.r.title}</b>
          <span>
            {over.r.metric} · {over.r.source}
          </span>
        </div>
      )}
      <div className="zoom">
        <button title="Zoom in" onClick={() => zoom(1.6)}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => zoom(0.625)}>
          <Minus />
        </button>
        <button title="Fit world" onClick={() => move(500, 222, 1)}>
          <Maximize />
        </button>
      </div>
      <span className="mapCoords">{cursor || "NATURAL EARTH"}</span>
    </div>
  );
}
