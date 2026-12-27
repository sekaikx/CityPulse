"""Build compact London road and place data from Overpass JSON exports."""
import argparse
import json
import re
from pathlib import Path

BOUNDS = [-0.205, 51.468, -0.045, 51.553]
SPEED = {
    "motorway": 112, "motorway_link": 64, "trunk": 80, "trunk_link": 48,
    "primary": 48, "primary_link": 40, "secondary": 40, "secondary_link": 32,
    "tertiary": 32, "tertiary_link": 32, "unclassified": 30,
    "residential": 30, "living_street": 15, "service": 20, "road": 30,
}
BLOCKED = {"private", "no", "customers", "destination", "delivery", "permit", "agricultural", "forestry"}

def inside(point):
    return BOUNDS[0] <= point["lon"] <= BOUNDS[2] and BOUNDS[1] <= point["lat"] <= BOUNDS[3]

def speed(tags, road):
    value = tags.get("maxspeed", "")
    match = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*(mph|km/h|kph)?\s*", value, re.I)
    if not match:
        return SPEED[road]
    number = float(match.group(1)) * (1.609344 if (match.group(2) or "").lower() == "mph" else 1)
    return max(5, min(130, round(number)))

def build(roads, places, output):
    nodes, edges, ids = [], [], {}
    def index(node_id, point):
        if node_id not in ids:
            ids[node_id] = len(nodes)
            nodes.append([round(point["lon"], 7), round(point["lat"], 7)])
        return ids[node_id]
    for way in roads["elements"]:
        tags = way.get("tags", {})
        road = tags.get("highway")
        access = next((tags[k] for k in ("motorcar", "motor_vehicle", "vehicle", "access") if k in tags), "")
        if road not in SPEED or access in BLOCKED or tags.get("highway") in ("bus_gate", "busway") or tags.get("bus") == "designated" and access not in ("yes", "designated", "permissive"):
            continue
        direction = tags.get("oneway", "").lower()
        if direction in ("no", "0", "false"):
            one = 0
        else:
            one = int(direction in ("yes", "1", "true", "-1", "reverse") or tags.get("junction") == "roundabout" or road == "motorway")
        refs, geom = way.get("nodes", []), way.get("geometry", [])
        for i in range(min(len(refs), len(geom)) - 1):
            a, b = geom[i], geom[i+1]
            if not a or not b or not inside(a) or not inside(b) or refs[i] == refs[i+1]:
                continue
            u, v = index(refs[i], a), index(refs[i+1], b)
            if direction in ("-1", "reverse"):
                u, v = v, u
            edges.append([u, v, tags.get("name", ""), speed(tags, road), one, road])
    entries, seen = [], set()
    for item in places["elements"]:
        tags = item.get("tags", {})
        point = item.get("center", item)
        if "lon" not in point or "lat" not in point or not inside(point) or not tags.get("name"):
            continue
        amenity = tags.get("amenity")
        category = "hospital" if amenity == "hospital" else "station" if tags.get("railway") in ("station", "halt", "subway_entrance") else "landmark"
        name = tags["name"]
        key = (name.casefold(), category)
        if key in seen:
            continue
        seen.add(key)
        entries.append([round(point["lon"], 7), round(point["lat"], 7), name, category])
    output.mkdir(parents=True, exist_ok=True)
    date = roads.get("osm3s", {}).get("timestamp_osm_base", "")
    for name, data in [("streets.json", {"date": date, "bounds": BOUNDS, "nodes": nodes, "edges": edges}), ("places.json", entries)]:
        (output / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(nodes)} nodes, {len(edges)} edges, {len(entries)} places; OSM base {date}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("roads", type=Path)
    parser.add_argument("places", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "public")
    args = parser.parse_args()
    build(json.loads(args.roads.read_text(encoding="utf-8")), json.loads(args.places.read_text(encoding="utf-8")), args.output)
