# OSM extracts

## Central London (legacy)

Street and place data © OpenStreetMap contributors, available under the
[Open Database License](https://www.openstreetmap.org/copyright).
The exports were retrieved from the Overpass API. The bundled street data
records its OSM database timestamp in `date`.

To regenerate with Python 3, from the WorldSignal directory run

    python scripts/fetch_streets.py ../map-raw
    python scripts/build_streets.py ../map-raw/roads.json ../map-raw/places.json

The bounding box is west −0.205, south 51.468, east −0.045, north 51.553.
Each segment joins consecutive OSM nodes within the box. Shared OSM node
identifiers preserve junctions without connecting roads that only cross
geometrically. Reverse one-way roads are reversed. A one-way flag of zero
permits travel in either direction. Access restrictions at way level are
filtered. Turn restrictions, conditional access, lane restrictions and
temporary closures are not modeled. Speeds use numeric maxspeed tags when
available, converting mph to km/h, and otherwise use road-class estimates.
Place coordinates are OSM nodes or bounding-box centers for other objects.
Stations include subway entrances. Duplicate place names within a category
are collapsed. Place categories are hospital, station and landmark.

River polygons are downloaded from Overpass and clipped to the same box.
Run python scripts/build_water.py --fetch to refresh public/water.json.
The conversion uses outer rings and omits inner holes.
Street access uses motorcar, motor_vehicle, vehicle, then access precedence.
Busway and bus gate highway classes are excluded. Node-level barriers are not modeled.

## London

The wider network uses a Geofabrik Greater London PBF. The bounding rectangle is west −0.50, south 51.35, east 0.18 and north 51.635, clipped to available roads. Some points near the rectangle's edges fall outside the extract. Build with Python 3 and osmium, starting from the repo root.

    python -m pip install osmium
    python scripts/wider_london.py path/to/greater-london-latest.osm.pbf

This writes gzip-compressed JSON to public/london/*.bin. Shared nodes and one-way rules are retained. Other points are simplified at a five-metre tolerance. Unnamed service roads, driveways and parking aisles are omitted. Central London landmarks are included as fallback entries. The smaller Central London map uses the original snapshot and graph, so its snapped points and results can differ.

## Helsinki

    python scripts/helsinki.py ../helsinki-raw

Bounds are west 24.73, south 60.13, east 25.20 and north 60.34. Twelve Overpass tiles supply roads. The place index includes English and Finnish search aliases for railway and airport locations. Use a fresh scratch folder for a new snapshot. The build creates gzip files from the exported JSON for faster network loading. Speed measurements come from Fintraffic directly and are never baked into the graph.
