import { useEffect, useRef, useState } from "react";
import {
  Map as GLMap,
  Marker,
  LngLatBounds,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Plus,
  Minus,
  Scan,
  Layers,
  Navigation,
  MapPin,
  TriangleAlert,
  Hospital,
  Ban,
  X,
} from "lucide-react";
import { areaName, hel, bearingLabel, speedName } from "./Travel";
import type { SpeedReading } from "./traffic";
import { baseStyle } from "./style";
import {
  center,
  road,
  section,
  type City,
  type Plan,
  type Trip,
  type Incident,
  type Closure,
} from "./model";
import type { Point } from "./routing";
setWorkerUrl(workerUrl);
export type View = { point?: Point; zoom?: number; overview?: boolean };
type Props = {
  speeds: SpeedReading[];
  sensor?: string;
  inspectSpeed: (r: SpeedReading) => void;
  city: City;
  mapMode: "usual" | "both" | "selected";
  alternative: boolean;
  fresh?: Partial<Plan>;
  pinPoint?: Point;
  plan: Plan;
  before: Trip | null;
  after: Trip | null;
  incidents: Incident[];
  view: View;
  onPick: (p: Point) => void;
  onIncident: (i: Incident) => void;
  onCut: (c: Closure) => void;
  onHospital: (node: number, name: string) => void;
  showHospitals: boolean;
  showFeed: boolean;
  selecting: string;
  preview?: Closure;
  cancel: () => void;
  credits: () => void;
};
const routes = [
  ["under", "after", "#050506", 9, 0.95],
  ["original", "before", "#b5b7bb", 3.5, 1],
  ["glow", "after", "#ffffff", 13, 0.12],
  ["changed", "after", "#ffffff", 4.4, 1],
  ["closed-glow", "closed", "#ff664e", 16, 0.28],
  ["closed", "closed", "#ff674f", 6, 1],
  ["preview", "preview", "#ffc669", 7, 1],
] as const;
export default function MapView(props: Props) {
  const { city, plan, before, after, view, preview } = props;
  const { streets } = city;
  const hasCut = !!plan.cuts.length || !!preview || props.alternative;
  const usual = props.mapMode === "usual";

  const element = useRef<HTMLDivElement>(null),
    ref = useRef<GLMap | null>(null),
    latest = useRef(props);
  latest.current = props;
  const [ready, setReady] = useState(false),
    [controls, setControls] = useState(false),
    [fallback, setFallback] = useState(false),
    [failed, setFailed] = useState(false);
  const [base, setBase] = useState(true),
    [hosp, setHosp] = useState(false),
    [feed, setFeed] = useState(true),
    [labels, setLabels] = useState(true);
  const [coords, setCoords] = useState(""),
    [zoom, setZoom] = useState(13);
  function fit(map: GLMap) {
    const bounds = new LngLatBounds();
    const { before, after, plan } = latest.current;
    for (const p of [
      ...(before?.points || []),
      ...(after?.points || []),
      streets.nodes[plan.start.node],
      streets.nodes[plan.end.node],
      ...plan.cuts.map((cut) => center(city, cut)),
      ...(latest.current.preview ? [center(city, latest.current.preview)] : []),
    ])
      bounds.extend(p);
    const w = element.current!.clientWidth,
      h = element.current!.clientHeight;
    map.fitBounds(bounds, {
      padding: {
        left: Math.min(w * 0.2, 146),
        right: Math.min(w * 0.2, 146),
        top: Math.min(h * 0.26, 172),
        bottom: Math.min(h * 0.25, 150),
      },
      maxZoom: 15.5,
      duration: ready ? 450 : 0,
    });
  }
  useEffect(() => {
    let map: GLMap;
    try {
      map = new GLMap({
        container: element.current!,
        style: baseStyle,
        attributionControl: false,
        center: hel ? [24.941, 60.171] : [-0.128, 51.501],
        zoom: 13,
        minZoom: 8,
        maxZoom: 18,
        maxBounds: [
          [streets.bounds[0] - 0.35, streets.bounds[1] - 0.21],
          [streets.bounds[2] + 0.35, streets.bounds[3] + 0.21],
        ],
        dragRotate: false,
        touchPitch: false,
        pitchWithRotate: false,
        keyboard: true,
      });
    } catch {
      setFailed(true);
      return;
    }
    ref.current = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new ScaleControl({ maxWidth: 90 }), "bottom-left");
    const update = () => {
      const { lng, lat } = map.getCenter();
      setCoords(
        lat.toFixed(4) +
          "° N  " +
          Math.abs(lng).toFixed(4) +
          "° " +
          (lng < 0 ? "W" : "E"),
      );
      setZoom(map.getZoom());
    };
    map.on("moveend", update);
    map.on("click", (e) => latest.current.onPick([e.lngLat.lng, e.lngLat.lat]));
    let lastWidth = element.current!.clientWidth;
    const observer = new ResizeObserver(() => {
      const width = element.current!.clientWidth;
      map.resize();
      if (
        width !== lastWidth &&
        !latest.current.view.point &&
        !latest.current.view.overview &&
        !latest.current.fresh
      )
        fit(map);
      lastWidth = width;
    });
    observer.observe(element.current!);
    map.once("style.load", () => {
      const [w, s, e, n] = streets.bounds;
      map.addSource("boundary", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: [
              [w, s],
              [e, s],
              [e, n],
              [w, n],
              [w, s],
            ],
          },
        },
      });
      map.addLayer({
        id: "extent",
        type: "line",
        source: "boundary",
        paint: {
          "line-color": "#cccccc",
          "line-width": 1.8,
          "line-dasharray": [4, 3],
        },
      });
      map.addSource("routes", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      for (const [id, key, color, width, opacity] of routes)
        map.addLayer({
          id,
          type: "line",
          source: "routes",
          filter: ["==", ["get", "id"], key],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": color,
            "line-width": width,
            "line-opacity": opacity,
            ...(key === "before" ? { "line-dasharray": [1.5, 2] } : {}),
          },
        });
      fit(map);
      update();
      setReady(true);
    });
    let offline = false;
    function offlineMap() {
      if (offline || !map.getLayer("extent")) return;
      offline = true;
      setFallback(true);
      const groups: Point[][][] = [[], []];
      for (const [a, b, , , , cls] of streets.edges) {
        const major = /primary|secondary|trunk|tertiary|motorway/.test(cls);
        if (streets.edges.length > 240000 && !major) continue;
        groups[major ? 1 : 0].push([streets.nodes[a], streets.nodes[b]]);
      }
      groups.forEach((coordinates, i) => {
        const id = "offline" + i;
        map.addSource(id, {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "MultiLineString", coordinates },
          },
        });
        map.addLayer(
          {
            id,
            type: "line",
            source: id,
            paint: {
              "line-color": i ? "#68696c" : "#3c3c3e",
              "line-width": i ? 2.5 : 1.15,
            },
          },
          "extent",
        );
      });
    }
    const timer = setInterval(() => {
      if (!map.getLayer("extent")) return;
      const count = map.queryRenderedFeatures(undefined, {
        layers: ["street0", "street1", "street2"],
      }).length;
      if (!count) offlineMap();
      else if (offline) {
        for (const id of ["offline0", "offline1"]) {
          map.removeLayer(id);
          map.removeSource(id);
        }
        offline = false;
        setFallback(false);
      }
    }, 6000);
    return () => {
      clearInterval(timer);
      observer.disconnect();
      map.remove();
      ref.current = null;
    };
  }, []);
  useEffect(() => {
    const map = ref.current;
    if (!map || !ready) return;
    if (view.point)
      map.easeTo({
        center: view.point,
        zoom: view.zoom || 15.5,
        duration: 460,
      });
    else if (view.overview) {
      const [w, s, e, n] = streets.bounds;
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 32, duration: 400 },
      );
    } else fit(map);
  }, [view, ready]);
  useEffect(() => {
    const map = ref.current;
    if (!map || !ready) return;
    const features: import("geojson").Feature[] = [];
    function path(id: string, points: Point[]) {
      if (points.length > 1)
        features.push({
          type: "Feature",
          properties: { id },
          geometry: { type: "LineString", coordinates: points },
        });
    }
    if (before && base && hasCut && !usual) path("before", before.points);
    if (after) path("after", after.points);
    function mark(id: string, cut: Closure) {
      for (const i of section(city, cut)) {
        const [a, b] = streets.edges[i];
        path(id, [streets.nodes[a], streets.nodes[b]]);
      }
    }
    if (!usual)
      plan.cuts.forEach((c) => {
        if (c.edge !== preview?.edge) mark("closed", c);
      });
    if (preview) mark("preview", preview);
    (map.getSource("routes") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features,
    });
    for (const name of ["roads", "landmarks", "rivers", "districts"])
      map.setLayoutProperty(name, "visibility", labels ? "visible" : "none");
  }, [ready, plan, base, before, after, preview, labels, usual]);
  useEffect(() => {
    const map = ref.current;
    if (!map || !ready) return;
    const pins: Marker[] = [];
    function pin(
      point: Point,
      cls: string,
      text: string,
      label: string,
      fn?: () => void,
    ) {
      const el = document.createElement(fn ? "button" : "div");
      el.className = "marker " + cls;
      el.title = label;
      el.setAttribute("aria-label", label);
      el.textContent = text;
      if (fn)
        el.onclick = (e) => {
          e.stopPropagation();
          if (latest.current.selecting) latest.current.onPick(point);
          else fn();
        };
      pins.push(new Marker({ element: el }).setLngLat(point).addTo(map!));
    }
    if ((hosp || props.showHospitals) && zoom >= 11)
      for (const h of city.hospitals)
        pin(streets.nodes[h.node], "hospital", "+", h.name, () =>
          props.onHospital(h.node, h.name),
        );
    if (feed || props.showFeed)
      for (const i of props.incidents)
        pin(i.point, "report", "!", i.title, () => props.onIncident(i));
    if (hel && (feed || props.showFeed)) {
      const stations = new Map<string, SpeedReading[]>();
      for (const r of props.speeds) {
        const key = r.point.join(",");
        const group = stations.get(key) ?? [];
        group.push(r);
        stations.set(key, group);
      }
      for (const group of stations.values()) {
        const current =
          group.find((r) => r.id === props.sensor) ??
          group.reduce((a, b) => (a.kmh < b.kmh ? a : b));
        const detail = group
          .map((r) => bearingLabel(r) + " " + Math.round(r.kmh) + " km/h")
          .join(" · ");
        pin(
          current.point,
          "speedDot" +
            (current.id === props.sensor ? " speedActive" : "") +
            (props.speeds.length > 8 && zoom < 11 && current.id !== props.sensor
              ? " tinySpeed"
              : ""),
          String(Math.round(current.kmh)),
          speedName(current.name) + " · " + detail,
          () => props.inspectSpeed(current),
        );
      }
    }
    if (props.pinPoint)
      pin(props.pinPoint, "chosenPoint", "•", "Selected point");
    if (preview)
      pin(center(city, preview), "pendingCut", "×", road(city, preview.edge));
    if (!usual)
      for (const cut of plan.cuts.filter((c) => c.edge !== preview?.edge))
        pin(center(city, cut), "cut", "×", road(city, cut.edge), () =>
          props.onCut(cut),
        );
    if (props.fresh?.start)
      pin(
        streets.nodes[props.fresh.start.node],
        "start",
        "A",
        props.fresh.start.name,
      );
    if (!props.fresh)
      for (const [k, p] of [plan.start, plan.end].entries())
        pin(streets.nodes[p.node], k ? "end" : "start", k ? "B" : "A", p.name);
    if (!props.fresh && after && after.meters > 900 && !props.pinPoint) {
      const against = new Set(before?.edges);
      const unique = after.points.filter(
        (_, i) => i < after.edges.length && !against.has(after.edges[i]),
      );
      const points = unique.length > 5 ? unique : after.points;
      const mid = points[Math.floor(points.length * 0.52)];
      const xy = map.project(mid);
      const safe = [
        streets.nodes[plan.start.node],
        streets.nodes[plan.end.node],
        ...plan.cuts.map((c) => center(city, c)),
      ];
      if (
        safe.every((p) => xy.dist(map.project(p)) > 90) &&
        props.speeds.every((r) => xy.dist(map.project(r.point)) > 75) &&
        element.current!.clientWidth > 560
      )
        pin(
          mid,
          "timePin",
          Math.max(1, Math.round(after.seconds / 60)) + " min",
          "Estimated driving time",
        );
    }
    return () => pins.forEach((p) => p.remove());
  }, [
    ready,
    plan,
    props.incidents,
    props.speeds,
    props.sensor,
    props.fresh,
    props.pinPoint,
    preview,
    usual,
    before,
    after,
    props.showHospitals,
    props.showFeed,
    hosp,
    feed,
    zoom,
  ]);
  return (
    <div className={"mapWrap " + (props.selecting ? "picking" : "")}>
      <div ref={element} className="map" />
      {failed && (
        <div className="mapError">
          WebGL 2 is unavailable. Enable hardware acceleration or open a
          different browser to view the map.
        </div>
      )}
      <div className="mapTop">
        <div className="region">
          <MapPin size={15} />
          {areaName} <span>{hel ? "FI" : "UK"}</span>
        </div>
        <div className="mapTools">
          <button
            title="Map layers"
            aria-label="Map layers"
            className={controls ? "on" : ""}
            onClick={() => setControls(!controls)}
          >
            <Layers />
          </button>
          <button
            title="Fit route"
            aria-label="Fit route"
            onClick={() => ref.current && fit(ref.current)}
          >
            <Scan />
          </button>
          <div>
            <button
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => ref.current?.zoomIn()}
            >
              <Plus />
            </button>
            <button
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => ref.current?.zoomOut()}
            >
              <Minus />
            </button>
          </div>
          <button
            title="Show study area"
            aria-label="Show study area"
            onClick={() =>
              ref.current?.fitBounds(streets.bounds, { padding: 28 })
            }
          >
            <Navigation className="north" />
          </button>
        </div>
      </div>
      {controls && (
        <div className="layers">
          <b>Map layers</b>
          {(
            [
              ["Baseline route", base, setBase, false],
              ["Districts & roads", labels, setLabels, false],
              [
                hel ? "Speed sensors" : "TfL disruptions",
                feed,
                setFeed,
                props.showFeed,
              ],
              ["Hospitals", hosp, setHosp, props.showHospitals],
            ] as const
          ).map(([text, state, change, lock]) => (
            <label key={text}>
              <input
                type="checkbox"
                checked={state || lock}
                disabled={lock}
                onChange={() => change(!state)}
              />
              {text}
            </label>
          ))}
        </div>
      )}
      {props.selecting && (
        <div className="prompt">
          {props.selecting}
          <button title="Cancel" onClick={props.cancel}>
            <X size={17} />
          </button>
        </div>
      )}
      {!props.fresh && (
        <div className="legend">
          {base && !usual && hasCut && before && (
            <span>
              <i className="dash" />
              Usual route
            </span>
          )}
          {after && (
            <span>
              <i className="solid" />
              {usual
                ? "Usual route"
                : props.alternative
                  ? "Backup"
                  : hasCut
                    ? "Detour"
                    : "Route"}
            </span>
          )}
          {!usual && !!plan.cuts.length && (
            <span>
              <Ban size={14} color="var(--red)" />
              Closure
            </span>
          )}
          {(feed || props.showFeed) && (
            <span>
              {hel ? (
                <i className="speedSymbol" />
              ) : (
                <TriangleAlert size={14} color="var(--gold)" />
              )}
              {hel ? "Speed · km/h" : "TfL report"}
            </span>
          )}
          {(hosp || props.showHospitals) && (
            <span>
              <Hospital size={14} />
              Hospital
            </span>
          )}
        </div>
      )}
      <div className="credits">
        <span>
          {fallback ? "Local streets · " : ""}
          {coords}
        </span>
        <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>{" "}
        ·{" "}
        <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">
          © OpenMapTiles
        </a>{" "}
        ·{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap
        </a>{" "}
        · <button onClick={props.credits}>Data credits</button>
      </div>
    </div>
  );
}
