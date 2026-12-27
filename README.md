# WorldSignal

**Track world events, compare reports and build a sourced briefing on one map.**

[Open the map](https://sekaikx.github.io/WorldSignal/) · [Download the full version](https://github.com/sekaikx/WorldSignal/releases/latest) · [Quick start](#run-the-full-version) · [Report a problem](https://github.com/sekaikx/WorldSignal/issues/new)

![Full WorldSignal map showing clustered reports, market prices, the timeline and a searchable event feed](docs/monitor.png)

WorldSignal brings ten public feeds into one workspace. Follow a country, check what changed since you opened the map and export the reports behind your findings. The map and text exports work without an AI key.

| Try it | What you get |
| --- | --- |
| [Browser demo](https://sekaikx.github.io/WorldSignal/) | Five feeds covering earthquakes, natural hazards and internet disruptions. Includes watchlists, bookmarks, brief exports and city routes. |
| [Full version](#run-the-full-version) | All five demo feeds plus BBC World, The Guardian, UN News, IMF PortWatch and Yahoo Finance. Includes optional NVIDIA summaries. |

## Try an investigation

**Has traffic through the Suez Canal changed?** In the full version, select **Trade → Via Suez**. Open the canal marker to compare its latest daily transit count with the median of up to 30 prior observations. Check the observation date before comparing it with current headlines.

Choose **All** and search for Egypt or Suez. Use **+** to collect a passage estimate and related reports. **Create brief** exports up to eight items with timestamps and original links. Proximity alone cannot establish what caused a change.

![Suez corridor with daily transit estimates for five passages](docs/trade.png)

<details>
<summary>More ways to use WorldSignal</summary>

- **Follow a region.** Choose countries in Watchlist. The updated count appears when new or revised reports arrive during your session.
- **Compare sources.** Select a numbered ring to review nearby reports. Matched USGS and EMSC earthquakes include both catalogue links.
- **Check market context.** Pick a symbol to inspect its timestamp, recent prices and change from the previous close. The full version covers 15 instruments across stocks, indices, commodities and currencies.
- **Explore a city.** Open City routes for London or Helsinki to compare routes and test closures. [See the route comparison](docs/compare.png).
- **Keep a record.** Bookmarks and watchlists stay in your browser. Download a brief to keep a portable copy.

</details>

## Run the full version

Install [Node.js](https://nodejs.org/) 22.18 or later. On Windows, extract the [latest release](https://github.com/sekaikx/WorldSignal/releases/latest) and double-click **Start WorldSignal.cmd**. The first run installs dependencies and builds the app.

For development on macOS, Linux or Windows, run

```sh
git clone https://github.com/sekaikx/WorldSignal.git
cd WorldSignal
npm ci
npm run dev
```

Open the local URL printed in the terminal. Use **Guide** for a walkthrough and **Sources & coverage** to inspect each feed.

## How the map works

The TypeScript adapters normalize public data into a shared report format. React renders a zoomable SVG map with D3 and Natural Earth geography. Screen-space clustering keeps overlapping reports selectable. The Node server caches publisher feeds, transit estimates and market prices. The browser fetches the five demo feeds directly.

- **Headlines** use country mentions for approximate placement. Conflict tags are keyword matches. Headlines without a clear location remain searchable under **Feed only**.
- **Trade** shows 28 maritime passages and three illustrative corridors. [IMF PortWatch](https://portwatch.imf.org/) estimates use UN Global Platform and Kpler data. Counts can be revised and the same vessel may cross multiple passages. Lines illustrate connections, without tracking individual ships.
- **Markets** uses Yahoo Finance chart data. Prices may be delayed. Markers indicate market reference cities.
- **Time filters** apply to events. Trade and market layers retain the latest snapshots until you select an individual timeline bar.

## Sources and limitations

While open, WorldSignal checks USGS and news every minute and other feeds every five minutes. Market results are cached for 15 minutes and shipping results for an hour. Providers may publish less frequently. Failed feeds retain previously loaded reports with a stale label. Coverage varies by provider.

| Source                                                | Data                                         |
| ----------------------------------------------------- | -------------------------------------------- |
| [USGS](https://earthquake.usgs.gov/earthquakes/feed/) | Magnitude 4.5+ earthquakes, past week        |
| [EMSC](https://www.seismicportal.eu/)                 | Additional earthquake reports                |
| [NASA EONET](https://eonet.gsfc.nasa.gov/)            | Open natural events with recent observations |
| [GDACS](https://www.gdacs.org/)                       | Disaster alerts and updates                  |
| [IODA](https://ioda.inetintel.cc.gatech.edu/)         | Country-level connectivity anomalies         |

Earthquake matches use time and approximate location. Natural event locations can represent an area. Internet markers use representative country centres. To reduce measurement artefacts, the app shows the latest detection lasting at least 15 minutes per country and excludes same-instrument starts across ten or more countries within five minutes. This can omit widespread events. A detection does not establish a nationwide outage or its cause. Border and offshore assignments can be incomplete. Consult official warnings for safety decisions.

## Optional NVIDIA summaries

The local server uses the existing NVIDIA key configuration. Set NVIDIA_API_KEY in the server environment or use `scripts/configure-key.ps1` on Windows. Restart the server after changing the key. Summarizing sends the selected public event details to NVIDIA. The server validates references and limits requests. Static hosting disables the integration.

## Build and verify

```sh
npm run verify
npm run test:world
npm run build:static
```

Run `node tests/affairs-browser.mjs` with the dev server running to check the combined map, country clusters, corridors, market data and mixed briefs against live feeds. Browser tests use Chrome. Set LIVE_NIM=1 to test the configured NVIDIA service and REQUIRE_ALL=1 to require all ten local feeds or all five demo feeds. Static output is in `dist-static/` and requires an HTTP or HTTPS host. The city planner and existing browser tests remain available.

## Software and data

WorldSignal adapts earthquake field mapping and matching from OSIRIS and natural-event parsing from Hermes OSINT Map. Their MIT notices and dependency licenses are in [THIRD_PARTY.txt](public/THIRD_PARTY.txt). Natural Earth map data is distributed through world-atlas. Public feed data remains subject to each provider's terms. City route data credits are in [scripts/DATA.md](scripts/DATA.md).
