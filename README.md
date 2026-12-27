# CityPulse

**Which road closure would change your journey most?** CityPulse compares driving routes in central London, checks nearby Transport for London reports and tests detours on an OpenStreetMap road network.

![Victoria to Waterloo, via Lambeth Bridge with Westminster Bridge closed](docs/london.png)

## Try it in a minute

1. Open the example trip from Victoria to Waterloo. The dashed route crosses Westminster Bridge. Closing it moves the drive to Lambeth Bridge, adding about a minute and 532 metres in the model.
2. Select **Test roads**. The scan tries up to 24 named stretches of the fastest remaining route, one at a time. Select **Lambeth Bridge** to see what a second closure would do. Preview the change, apply it or go back. **Undo** restores the last trip.
3. Select **New trip**. Search by place, street or full UK postcode, use your location or pick two points on the map. Both points must be within the central London boundary. A new trip starts with clear roads.
4. Select **Compare routes** to see up to two backups. Choose one to update the map and the list of reports within 250 metres. In **Disruptions**, filter by proximity and check the affected street and direction. TfL reports refresh every five minutes and never block roads automatically.
5. **Save trip** keeps the selected route in this browser. **Share & export** produces a link, a printable offline HTML report or GeoJSON. Links contain the places, snapped road nodes, closures and backup choice. They require the same street data version. Use the report to send a trip from a local installation.

The driving estimates use mapped speeds. Delays from live traffic, junctions and signals are excluded. Check TfL and current navigation guidance before travelling.

## Run locally

Use Node.js 22.18 or later and a browser with WebGL 2. On Windows, double-click **Start CityPulse.cmd**. The first run installs dependencies, builds the app and opens it on the loopback interface. To refresh an existing build after changing the source, run `npm run build`.

For development on any platform, run

```sh
npm ci
npm run dev
```

Open the local URL printed in the terminal. The base map, public data feeds and local quick tools work without a key.

## Static hosting

Run `npm run build:static` and serve the contents of `dist-static/` over HTTPS at the root of a site or a subdirectory. The app loads compressed road and place data, with JSON fallback for older browsers. Opening the HTML directly from disk will block data requests. Public deployments should review the usage conditions linked below.

The static build includes the planner, disruption feed, closure tests, bridge comparisons, hospital access and exports. It disables the NVIDIA question box and provider requests. Keep the development and preview servers on loopback. A shared NVIDIA service would need authentication and per-user quotas.

## Route analyst

![Comparing bridge closures and their effects on hospitals](docs/compare.png)

Open **Analysis** or press **Ctrl K**. Choose a local tool, or ask a question if NVIDIA is configured. Only **Apply preview** changes the active trip. Follow-up questions use the selected preview until you leave the Analyst. You can copy a report or click a hospital to preview the drive to it.

- “Compare closing Westminster, Lambeth and Waterloo bridges one at a time.”
- “What if Lambeth Bridge closes too? Which hospitals take longer to reach?”
- “Show TfL reports within 500 m of my route.”
- “Drive from Trafalgar Square to The Shard with all roads open.”

Comparison candidates start open. Each is tested separately against the stated starting roads. The hospital table always compares each result with clear roads. Nearby reports are ordered by the distance from the report point to the nearest part of the route. Distance alone does not establish an impact.

The three quick tools run locally without a key. For typed questions, set the server environment variable **NVIDIA_API_KEY** before starting the app. On Windows you can also run **powershell -NoProfile -File scripts/configure-key.ps1** in the project directory and enter a key at the hidden prompt. Restart after changing credentials. An encrypted key is specific to the Windows account and machine that saved it.

The local Vite server handles both development and preview requests. Serving the static dist folder alone provides only the local tools. Keep the server on loopback. This application has no multi-user authentication.

### How it works

The server requests structured JSON from [NVIDIA Nemotron 3.5 Lightning](https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b). It accepts only a small set of operations, up to six named closure candidates and report distances of 10 to 5,000 metres. Road names are checked against the local index. The model cannot provide measurements, invoke arbitrary code or modify saved trips. It can still misunderstand a request. Verify the names and segments shown in the preview.

## How the comparisons work

- **Closure preview** blocks a junction-to-junction section or an adjoining named stretch, including mapped parallel carriageways. The amber highlight shows the proposed extent. The scan groups identical detours, separates unreachable destinations and folds changes under ten seconds.
- **Backup routes** are generated by excluding selected parts of the fastest route while keeping existing closures. The search filters out high-overlap and excessively long candidates. It can miss valid alternatives. Relative times in the options list compare against the fastest remaining route. The main trip summary compares against clear roads.
- **Disruption matching** measures the distance from each TfL report to the nearest segment of the selected route. A closure preview is available when the reported street name matches a mapped street within 120 metres. Works nearby may affect a different road or direction.
- **Hospital access** compares routes from the start pin to mapped hospital sites. In **Analysis**, choose **Compare all hospital sites** and filter to sites that become slower or unreachable.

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

The browser calculates routes locally. Geolocation requires a user action. A submitted postcode goes to [Postcodes.io](https://postcodes.io/). OpenFreeMap receives tile and label requests for the viewed area. TfL receives the same road disruption request regardless of the chosen trip. Submitting a typed question sends the question, current endpoint names and closure names to NVIDIA via the local server. Neither the map database nor your saved trips are uploaded. There is no application account, remote scenario storage or analytics.

## Verify

```sh
npm test
npm run build
npm run test:browser
npm run test:analyst
```

Set `LIVE_POSTCODE=1` to test a real postcode lookup. The default test uses a fixture for that request. The browser check uses locally installed Google Chrome and a production preview on port 4271. It exercises closure changes, persistence, export, the live feed when reachable, mobile layout and a simulated upstream outage. The analyst browser check uses a controlled model response by default. Set the environment variable `LIVE_NIM=1` to run its hospital question against the NVIDIA service. The model tests use the bundled streets together with small graphs for one-way travel, unreachable destinations and divided roads.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived databases in `public/streets.json`, `public/places.json` and `public/water.json` are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Tiles by [OpenFreeMap](https://openfreemap.org/) and © [OpenMapTiles](https://openmaptiles.org/).

Powered by TfL Open Data. Contains OS data © Crown copyright and database rights 2016. Geomni UK Map data © and database rights [2019]. See [TfL terms](https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service) and [registration guidance](https://api-portal.tfl.gov.uk/) before wider deployment.

Postcode lookup uses [Postcodes.io](https://postcodes.io/) and the ONS Postcode Directory. Contains OS data © Crown copyright and database right and National Statistics data © Crown copyright and database right.

Interface built with React, MapLibre GL JS, Lucide, Space Grotesk, Inter and IBM Plex Mono.
