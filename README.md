# CityPulse

A global public-event monitor for researchers and operations teams. Explore earthquakes, natural hazards and country-level internet disruption signals, verify source reports, follow countries and assemble a briefing.

## Start

Install Node.js 22.18 or later, then run

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. The world monitor opens by default. **City routes** opens the existing London and Helsinki planner. **World affairs** opens news, commercial passage trends and market snapshots. The affairs feeds require the local server.

## Investigate a report

1. Choose a time range and event category. Search the report list by place, source or event name.
2. Select a country or map marker. Drag to pan and use the zoom controls to inspect an area.
3. Open a report to see its timestamp, measurement, location and original sources. Matched earthquake reports link to both catalogues.
4. Use **Watchlist** to follow countries. Bookmarks save report snapshots in this browser.
5. Select the plus on up to eight reports, then choose **Create brief**. Download the source list or request a short NVIDIA summary when configured. Verify the numbered references.

The in-app Guide explains these steps. Watchlists and saved reports stay in local browser storage.

## World affairs

Open World affairs from the top navigation. Filter headlines by Conflict or Trade, search publishers and bookmark stories. Conflict tags use headline keywords and do not establish verified incidents. Select a passage on the Trade routes map or list to inspect daily transit counts and the prior median. Markets shows indices, individual stocks, commodities and currency snapshots with timestamps.

News links come from BBC World, The Guardian and UN News RSS feeds. Transit estimates come from [IMF PortWatch](https://portwatch.imf.org/) using UN Global Platform and Kpler data. They are delayed and can be revised. The map marks approximate passage reference points and does not track ships. Quotes use Yahoo Finance chart endpoints and may be delayed or unavailable. Review provider terms before redistributing data. The static build cannot serve the affairs API, so use the local server for this view.

## Sources and limitations

The browser checks feeds every five minutes. Failed feeds retain previously loaded reports with a stale label. Coverage varies by provider.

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

Run `node tests/affairs-browser.mjs` with the dev server running to check the affairs view against live feeds. Browser tests use Chrome. Set LIVE_NIM=1 to test the configured NVIDIA service and REQUIRE_ALL=1 to require all five feeds. Static output is in `dist-static/` and requires an HTTP or HTTPS host. The city planner and existing browser tests remain available.

## Software and data

CityPulse adapts earthquake field mapping and matching from OSIRIS and natural-event parsing from Hermes OSINT Map. Their MIT notices and dependency licenses are in [THIRD_PARTY.txt](public/THIRD_PARTY.txt). Natural Earth map data is distributed through world-atlas. Public feed data remains subject to each provider's terms. City route data credits are in [scripts/DATA.md](scripts/DATA.md).
