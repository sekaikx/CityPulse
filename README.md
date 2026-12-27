# CityPulse

Compare driving routes, test road closures and see current road conditions in London and Helsinki. The planner uses local OpenStreetMap data, so comparing routes works even if an external traffic feed goes down.

![London detour across Lambeth Bridge](docs/london.png)

## How to use CityPulse

Open **Guide** in the top right for a walkthrough. On narrow screens look for the question mark. The first three steps open the relevant tool for you.

1. Choose **London** or **Helsinki** beside the CityPulse logo. A city change opens that city's example. Save a trip before switching to keep it. **Central London** preserves access to trips saved in the original version.
2. Select **New trip**. Type a landmark or street, use your location or select a point on the map for each end of the drive. The London search also accepts full UK postcodes. Both endpoints must be inside the same dashed boundary.
3. In London, open **Disruptions**. The planner includes TfL reports within 250 m of your route. Select a report to check the named street and direction. Try **Heathrow Terminal 5 → Canary Wharf** to see a cross-city trip.
4. In Helsinki, open **Traffic**. Select a speed reading to zoom to the station and see its measurement time. Where a sensor is close to your route and faces roughly the same way, choose **Preview avoiding this section** to test a detour. Check the amber section before applying it. **Helsinki Central Station → Helsinki Airport Station** is a useful example.
5. **Test roads** ranks the effects of independent simulated closures. **Compare routes** lets you choose a backup. White shows your selected path and dashes show the normal route. **Undo** restores the previous trip.
6. **Save trip** keeps a copy in this browser. **Share & export** creates a link, printable HTML report or GeoJSON. The link contains the place names, snapped points, closures and backup choice. It requires the same network version. For a trip on localhost use the report to share outside your device.

## What the live data means

![Helsinki airport journey with roadside measurements](docs/helsinki.png)

| Source | Coverage and limitations |
| --- | --- |
| [Fintraffic / Digitraffic](https://www.digitraffic.fi/en/road-traffic/lam/) | Helsinki region. Five-minute mean speeds in km/h, per direction. The browser checks every three minutes and excludes readings older than 15 minutes. Nearby means within 100 metres and roughly aligned within 30 degrees. Parallel roads can match. Zoom in for speed labels or select a dot. At a station with two directions the map shows the lower reading unless a direction is selected. |
| [Transport for London](https://api.tfl.gov.uk/Road/all/Disruption) | London road reports refresh every five minutes. Works, incidents and reported closures are advisory. This feed does not include vehicle speeds. |
| [TomTom Routing](https://developer.tomtom.com/routing-api/documentation/tomtom-maps/calculate-route) | Optional London drive check on the local server. Set `TOMTOM_API_KEY` in the server environment or ignored `.env.local` file and restart the server. **Check live drive** sends both snapped coordinates to TomTom only on request. It compares a separate traffic-aware drive with its free-flow time and shows average speed over that drive. Your selected path and simulated closures are not sent. The result expires after five minutes. |

**The main trip time is a model estimate.** Sensor measurements apply to specific sites, not every road travelled. CityPulse does not extrapolate them to the entire journey. **Open drive in Google Maps** sends the two points to Google on click. Always check current navigation guidance before travelling.

## Run locally

Use Node.js 22.18 or later and a modern browser with WebGL 2 and DecompressionStream. On Windows, double-click **Start CityPulse.cmd**. The first run installs dependencies, builds the app and opens it on the loopback interface. To refresh an existing build after changing the source, run `npm run build`.

For development on any platform, run

```sh
npm ci
npm run dev
```

Open the local URL printed in the terminal. The base map, public data feeds and local quick tools work without a key.

## Static hosting

Run `npm run build:static` and serve the contents of `dist-static/` over HTTPS at the root of a site or a subdirectory. The app loads compressed road and place data, with a JSON fallback for Central London and Helsinki. Opening the HTML directly from disk will block data requests. Public deployments should review the usage conditions linked below.

The static build includes the planner, disruption feed, closure tests, bridge comparisons, hospital access and exports. It disables the NVIDIA and TomTom integrations. Keep the development and preview servers on loopback. A shared NVIDIA service would need authentication and per-user quotas.

## Route analyst

![Comparing bridge closures and their effects on hospitals](docs/compare.png)

In London, open **Analysis** or press **Ctrl K**. Choose a local tool, or ask a question if NVIDIA is configured. Only **Apply preview** changes the active trip. Follow-up questions use the selected preview until you leave the Analyst. You can copy a report or click a hospital to preview the drive to it.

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
- **Hospital access** compares routes from the start pin to mapped hospital sites. In Helsinki use **Hospitals**. In London open **Analysis**, choose **Compare all hospital sites** and filter to sites that become slower or unreachable.

## Where the numbers come from

The London boundary spans approximately 47 by 32 km. Helsinki spans 26 by 23 km. Coverage is limited to roads in the extracts. See [data preparation](scripts/DATA.md) for the exact extent, processing assumptions and rebuild commands. Node coordinates use longitude then latitude. The map displays the study boundary as a dashed line at city scale.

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
npm run test:regions
```

Set `LIVE_POSTCODE=1` to test a real postcode lookup. The default test uses a fixture for that request. Set `LIVE_SPEEDS=1` to require current observations during the regional test. The browser check uses locally installed Google Chrome and a production preview on port 4271. It exercises closure changes, persistence, export, the live feed when reachable, mobile layout and a simulated upstream outage. The analyst browser check uses a controlled model response by default. Set the environment variable `LIVE_NIM=1` to run its hospital question against the NVIDIA service. The model tests use the bundled streets together with small graphs for one-way travel, unreachable destinations and divided roads.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived databases in `public/london/`, `public/helsinki/`, `public/streets.json`, `public/places.json` and `public/water.json` are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Tiles by [OpenFreeMap](https://openfreemap.org/) and © [OpenMapTiles](https://openmaptiles.org/).

Powered by TfL Open Data. Contains OS data © Crown copyright and database rights 2016. Geomni UK Map data © and database rights [2019]. See [TfL terms](https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service) and [registration guidance](https://api-portal.tfl.gov.uk/) before wider deployment.

Postcode lookup uses [Postcodes.io](https://postcodes.io/) and the ONS Postcode Directory. Contains OS data © Crown copyright and database right and National Statistics data © Crown copyright and database right.

Helsinki speed data © [Fintraffic / Digitraffic](https://www.digitraffic.fi/en/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app filters the source data by area, age and direction and rounds km/h for display. London OSM extract from [Geofabrik](https://download.geofabrik.de/europe/united-kingdom/england/greater-london.html).

Interface built with React, MapLibre GL JS, Lucide, Space Grotesk, Inter and IBM Plex Mono.
