import { memo } from "react";
import { lands, xy } from "../world/atlas";
import type { Passage } from "./types";

// Approximate geographic reference points for major commercial passages.
const points: Record<string, [number, number]> = {
  chokepoint1: [32.3, 30.4],
  chokepoint2: [-79.7, 9.1],
  chokepoint3: [29.1, 41.1],
  chokepoint4: [43.3, 12.6],
  chokepoint5: [100, 3],
  chokepoint6: [56.3, 26.5],
  chokepoint7: [18.5, -34.5],
  chokepoint8: [-5.6, 35.9],
  chokepoint9: [1.4, 51],
  chokepoint10: [12.7, 56],
  chokepoint11: [119.5, 24.5],
  chokepoint12: [129, 34],
};
const Land = memo(function Land() {
  return (
    <g>
      {lands.map((l) => (
        <path
          key={l.code}
          d={l.d || ""}
          fill="#20262d"
          stroke="#36404a"
          strokeWidth=".65"
        />
      ))}
    </g>
  );
});
export default function PassageMap({
  routes,
  open,
}: {
  routes: Passage[];
  open: (id: string) => void;
}) {
  return (
    <div className="passageMap">
      <svg
        className="atlasSvg"
        viewBox="0 45 1000 400"
        role="img"
        aria-label="Map of major commercial passages"
      >
        <defs>
          <pattern
            id="tradeGrid"
            width="41.67"
            height="41.67"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M41.67 0H0V41.67"
              fill="none"
              stroke="#262d35"
              strokeWidth=".7"
            />
          </pattern>
        </defs>
        <rect x="0" y="45" width="1000" height="400" fill="url(#tradeGrid)" />
        <Land />
        {routes.map((p) => {
          const point = points[p.id];
          if (!point) return null;
          const [x, y] = xy(point);
          return (
            <g
              key={p.id}
              transform={`translate(${x} ${y})`}
              role="button"
              tabIndex={0}
              aria-label={p.name}
              onClick={() => open(p.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  open(p.id);
                }
              }}
            >
              <title>
                {p.name} · {p.ships} transits on {p.date}
              </title>
              <circle r="10" fill="#9fc5ff" opacity=".16" />
              <circle
                r="4.5"
                fill="#b4d3ff"
                stroke="#10151c"
                strokeWidth="1.5"
              />
            </g>
          );
        })}
      </svg>
      <p>
        Major passages · Select a marker for daily transit history. Locations
        are approximate.
      </p>
    </div>
  );
}
