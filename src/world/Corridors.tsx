import { xy } from "./atlas";
import type { Point, Signal } from "./types";

// Simplified commercial corridor diagrams. Vertices are never vessel observations.
const common: Point[] = [
  [1.4, 51],
  [-5, 49],
  [-10, 44],
  [-10, 37],
  [-5.6, 35.9],
];
const east: Point[] = [
  [78, 5],
  [89, 5],
  [95, 6],
  [100, 3],
  [103.7, 1.2],
];
export const corridors: { label: string; passages: number[]; path: Point[] }[] =
  [
    {
      label: "Via Suez",
      passages: [9, 8, 1, 4, 5],
      path: [
        ...common,
        [3, 37],
        [11, 37.4],
        [15, 35],
        [26, 33.1],
        [32.3, 31.3],
        [32.3, 30.4],
        [32.6, 29.9],
        [34, 27],
        [38, 21],
        [41.5, 15],
        [43.3, 12.6],
        [51.8, 12.5],
        [60, 10],
        ...east,
      ],
    },
    {
      label: "Via the Cape",
      passages: [9, 7, 5],
      path: [
        ...common.slice(0, -1),
        [-17, 26],
        [-19, 14],
        [-14, 4],
        [-3, -10],
        [8, -24],
        [16, -34],
        [20, -36.2],
        [30, -35],
        [46, -28],
        [56, -18],
        [68, -4],
        ...east,
      ],
    },
    {
      label: "Persian Gulf",
      passages: [6, 5],
      path: [
        [51, 26],
        [54, 26],
        [56.3, 26.5],
        [58, 24.5],
        [61, 22],
        [69, 13],
        ...east,
      ],
    },
  ];
export function Routes({ index }: { index: number }) {
  return (
    <g pointerEvents="none">
      {corridors.map((route, i) => (
        <polyline
          key={route.label}
          points={route.path.map((p) => xy(p).join(",")).join(" ")}
          fill="none"
          stroke={i === index ? "#74efd2" : "#8dabc5"}
          strokeWidth={i === index ? 2 : 1.2}
          strokeOpacity={i === index ? 0.95 : 0.45}
          strokeDasharray={i === index ? undefined : "4 4"}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </g>
  );
}
export function CorridorMenu({
  index,
  choose,
}: {
  index: number;
  choose: (i: number) => void;
}) {
  return (
    <div className="corridorMenu">
      <span>Illustrative routes</span>
      {corridors.map((c, i) => (
        <button
          key={i}
          aria-pressed={index === i}
          onClick={() => choose(i === index ? -1 : i)}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
export function Trend({ row }: { row: Signal }) {
  const data = row.history || [];
  if (data.length < 2) return null;
  const values = data.map((d) => d.value),
    min = Math.min(...values),
    max = Math.max(...values);
  const points = values
    .map((v, i) =>
      [
        (i * 280) / (values.length - 1),
        max === min ? 23 : 43 - (40 * (v - min)) / (max - min),
      ].join(","),
    )
    .join(" ");
  return (
    <svg
      className="series"
      role="img"
      aria-label={
        "Oldest to newest, range " + min.toFixed(2) + " to " + max.toFixed(2)
      }
      viewBox="-1 0 282 48"
    >
      <polyline
        points={points}
        fill="none"
        stroke={(row.change ?? 0) < 0 ? "#ff9988" : "#80dfc6"}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
