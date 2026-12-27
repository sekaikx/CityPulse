# London map data

Street and place data © OpenStreetMap contributors, available under the
[Open Database License](https://www.openstreetmap.org/copyright).
The exports were retrieved from the Overpass API. The bundled street data
records its OSM database timestamp in `date`.

To regenerate with Python 3, from the CityPulse directory run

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
