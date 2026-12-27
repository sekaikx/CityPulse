# CityPulse

Inspect road disruptions and test how a street closure changes driving routes in central London. The example trip runs from London Victoria to London Waterloo. Close Westminster Bridge and compare the detour across Lambeth Bridge.

![CityPulse showing the Victoria to Waterloo detour across Lambeth Bridge](docs/london.png)

## Run locally

Use Node.js 22.18 or later and a browser with WebGL 2. On Windows, double-click **Start CityPulse.cmd**. The first run installs dependencies, builds the app and opens it on the loopback interface. To refresh an existing build after changing the source, run `npm run build`.

For development on any platform, run

```sh
npm ci
npm run dev
```

Open the local URL printed in the terminal. No API key is required for the current public requests.

## Test a change

1. Click **Clear all** to restore the baseline. Choose A and B from the local street and place index or select points on the map.
2. Choose **Add closure** and search for a bridge, or click a street. Check the amber preview. The default street section extends between junctions. The named stretch option follows adjoining same-name sections including nearby parallel carriageways. Confirm the closure to recalculate.
3. Inspect the dashed baseline and cyan scenario. Compare the distance, free-flow time and ordered street lists. Multiple closures can be applied together.
4. **Access** compares modelled journeys from A to hospital sites. Filter to slower or disconnected destinations. Select a site to inspect its route.
5. **Disruptions** shows active TfL reports inside the study boundary. Open a report to review its direction and any streets reported closed. The preview searches for the named street within 120 metres. If it can't find one, select the relevant road yourself. The report never changes the routing network automatically.
6. **Save scenario** stores trips in this browser for this origin and network snapshot. **Export** downloads GeoJSON with route shapes, metrics, endpoints, excluded segments and the data timestamp. Use the reset arrow to restore the example.

## Where the numbers come from

The bundled OpenStreetMap snapshot covers approximately 11 by 9 km. See [data preparation](scripts/DATA.md) for the exact extent, processing assumptions and rebuild commands. Node coordinates use longitude then latitude. The map displays the study boundary as a dashed line at city scale.

| Input | How it is used |
| --- | --- |
| OpenStreetMap streets | A local directed graph preserves road geometry, one-way direction and shared junctions. Endpoints snap to nearby nodes on the main mutually reachable network. |
| Road speeds | Each segment costs length divided by the mapped speed limit or a class default. Dijkstra's algorithm finds the lowest total time before and after excluding selected edges. |
| Hospitals | OpenStreetMap sites tagged as hospitals, using a node or a bounding-box centre. The comparison uses a single-source shortest path search for each network state. |
| [TfL reports](https://api.tfl.gov.uk/Road/all/Disruption) | Browser requests on startup, manual refresh and every five minutes. Upstream responses may be cached. Failed requests show offline or stale status. Report points may identify junctions or areas. |
| [OpenFreeMap](https://openfreemap.org/) | Vector basemap and labels displayed with [MapLibre GL JS](https://maplibre.org/). If the tiles fail, the map draws streets from the local graph and river geometry. |

**Limits.** This is a planning comparison. Times exclude live congestion, traffic lights and junction delays. Conditional access rules, node barriers and turn restrictions are incomplete or absent. A closure removes every direction represented by the selected segments. A hospital marker may be far from an entrance and does not indicate capacity, an emergency department or availability. A route marked unreachable may have an alternative outside the study boundary. Do not use for navigation, dispatch or emergency decisions.

Route selection and calculation stay in the browser. OpenFreeMap receives tile and label requests for the viewed area. TfL receives the same road disruption request regardless of the chosen trip. There is no application account, remote scenario storage or analytics.

## Verify

```sh
npm test
npm run build
npm run test:browser
```

The browser check uses locally installed Google Chrome and a production preview on port 4271. It exercises closure changes, persistence, export, the live feed when reachable, mobile layout and a simulated upstream outage. The model tests use the bundled streets together with small graphs for one-way travel, unreachable destinations and divided roads.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived databases in `public/streets.json`, `public/places.json` and `public/water.json` are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Tiles by [OpenFreeMap](https://openfreemap.org/) and © [OpenMapTiles](https://openmaptiles.org/).

Powered by TfL Open Data. Contains OS data © Crown copyright and database rights 2016. Geomni UK Map data © and database rights [2019]. See [TfL terms](https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service) and [registration guidance](https://api-portal.tfl.gov.uk/) before wider deployment.

Interface built with React, MapLibre GL JS, Lucide, Space Grotesk, Inter and IBM Plex Mono.
