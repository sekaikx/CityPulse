import type { StyleSpecification, LayerSpecification } from "maplibre-gl";
const vector = { source: "world" };
const road = { ...vector, "source-layer": "transportation" };
const textPaint = {
  "text-color": "#a7a7aa",
  "text-halo-color": "#111113",
  "text-halo-width": 1.8,
};
const textLayout = {
  "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]],
  "text-font": ["Noto Sans Regular"],
};
const streets: LayerSpecification[] = [];
for (const [i, types] of [
  ["service", "track", "minor", "tertiary_link"],
  ["tertiary", "secondary"],
  ["primary", "trunk", "motorway"],
].entries()) {
  streets.push({
    id: "street" + i,
    type: "line",
    ...road,
    filter: ["in", ["get", "class"], ["literal", types]],
    paint: {
      "line-color": ["#39393c", "#4c4c50", "#606064"][i],
      "line-width": [
        "interpolate",
        ["exponential", 1.5],
        ["zoom"],
        10,
        [0.3, 0.7, 1.2][i],
        13,
        [1.2, 2.3, 3][i],
        16,
        [6, 9, 12][i],
        19,
        32,
      ],
    },
    layout: { "line-join": "round", "line-cap": "round" },
  });
}
export const baseStyle = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    world: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    river: {
      type: "geojson",
      data: new URL("water.json", document.baseURI).href,
    },
  },
  layers: [
    {
      id: "night",
      type: "background",
      paint: { "background-color": "#18181b" },
    },
    {
      id: "greens",
      type: "fill",
      ...vector,
      "source-layer": "park",
      paint: { "fill-color": "#252729", "fill-opacity": 0.9 },
    },
    {
      id: "wood",
      type: "fill",
      ...vector,
      "source-layer": "landcover",
      filter: ["in", ["get", "class"], ["literal", ["wood", "grass"]]],
      paint: { "fill-color": "#252729" },
    },
    {
      id: "thames",
      type: "fill",
      source: "river",
      paint: { "fill-color": "#060709", "fill-outline-color": "#33343b" },
    },
    {
      id: "water",
      type: "fill",
      ...vector,
      "source-layer": "water",
      paint: { "fill-color": "#060709", "fill-outline-color": "#44444a" },
    },
    {
      id: "buildings",
      type: "fill",
      ...vector,
      "source-layer": "building",
      minzoom: 12,
      paint: {
        "fill-color": "#262629",
        "fill-outline-color": "#313135",
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0, 14, 0.95],
      },
    },
    {
      id: "tracks",
      type: "line",
      ...road,
      filter: ["in", ["get", "class"], ["literal", ["rail", "transit"]]],
      paint: {
        "line-color": "#4a4a4e",
        "line-dasharray": [2, 2],
        "line-width": 1,
        "line-opacity": 0.65,
      },
    },
    {
      id: "footways",
      type: "line",
      ...road,
      filter: ["==", ["get", "class"], "path"],
      minzoom: 13,
      paint: {
        "line-color": "#444448",
        "line-width": 0.8,
        "line-opacity": 0.7,
      },
    },
    ...streets,
    {
      id: "rivers",
      type: "symbol",
      ...vector,
      "source-layer": "water_name",
      layout: {
        ...textLayout,
        "symbol-placement": "line",
        "text-letter-spacing": 0.22,
        "text-size": 12,
        "text-transform": "uppercase",
      },
      paint: { ...textPaint, "text-color": "#929296" },
    },
    {
      id: "districts",
      type: "symbol",
      ...vector,
      "source-layer": "place",
      filter: [
        "in",
        ["get", "class"],
        [
          "literal",
          ["city", "town", "suburb", "neighbourhood", "quarter", "village"],
        ],
      ],
      layout: {
        ...textLayout,
        "text-transform": "uppercase",
        "text-letter-spacing": 0.18,
        "text-size": ["interpolate", ["linear"], ["zoom"], 10, 10, 15, 15],
        "text-padding": 12,
      },
      paint: { ...textPaint, "text-color": "#c1c1c4" },
    },
    {
      id: "roads",
      type: "symbol",
      ...vector,
      "source-layer": "transportation_name",
      minzoom: 12,
      layout: {
        ...textLayout,
        "symbol-placement": "line",
        "symbol-spacing": 380,
        "text-size": ["interpolate", ["linear"], ["zoom"], 12, 10, 16, 13],
        "text-max-angle": 28,
        "text-padding": 6,
      },
      paint: textPaint,
    },
    {
      id: "landmarks",
      type: "symbol",
      ...vector,
      "source-layer": "poi",
      minzoom: 14,
      filter: [
        "in",
        ["get", "class"],
        ["literal", ["attraction", "museum", "hospital", "railway", "stadium"]],
      ],
      layout: { ...textLayout, "text-size": 11, "text-padding": 12 },
      paint: textPaint,
    },
  ],
} as StyleSpecification;
