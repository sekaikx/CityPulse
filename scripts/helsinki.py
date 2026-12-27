"""Download and build the Helsinki road and place exports from Overpass."""
import argparse
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path
import build_streets as builder

BOUNDS = [24.73, 60.13, 25.20, 60.34]
ROADS = "motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|road"
HOSTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter",
         "https://overpass.private.coffee/api/interpreter", "https://overpass.osm.jp/api/interpreter"]

def download(query):
    for host in HOSTS * 2:
        try:
            req = urllib.request.Request(host, data=urllib.parse.urlencode({"data": query}).encode(),
                headers={"User-Agent": "WorldSignalMap/1.0 (Helsinki map export)"})
            with urllib.request.urlopen(req, timeout=200) as response:
                data = json.load(response)
            if "remark" in data:
                raise RuntimeError(data["remark"])
            return data
        except Exception as error:
            print(host, error, flush=True)
            time.sleep(2)
    raise RuntimeError("Overpass unavailable")

def main(raw, output):
    raw.mkdir(parents=True, exist_ok=True)
    west, south, east, north = BOUNDS
    for kind in ("roads", "places"):
        combined, timestamp = {}, ""
        rows, cols = (3, 4) if kind == "roads" else (1, 1)
        for row in range(rows):
            for col in range(cols):
                box = ",".join(str(v) for v in (south+(north-south)*row/rows,
                    west+(east-west)*col/cols, south+(north-south)*(row+1)/rows,
                    west+(east-west)*(col+1)/cols))
                if kind == "roads":
                    query = f'[out:json][timeout:180];way[highway~"^({ROADS})$"]({box});out body geom;'
                else:
                    query = f'''[out:json][timeout:120];(
                    nwr[amenity~"^(hospital|clinic|theatre|cinema|library|university|townhall|place_of_worship)$"][name]({box});
                    nwr[railway~"^(station|halt|subway_entrance)$"][name]({box});
                    nwr[tourism~"^(attraction|museum|gallery|viewpoint)$"][name]({box});
                    nwr[aeroway=aerodrome][name]({box});
                    nwr[historic][name]({box});
                    nwr[leisure=park][name]({box});
                    );out center;'''
                path = raw / ("places-full.json" if kind == "places" else f"{kind}-{row}-{col}.json")
                print(kind, row, col, flush=True)
                if path.exists():
                    data = json.loads(path.read_text(encoding="utf-8"))
                else:
                    data = download(query)
                    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
                timestamp = max(timestamp, data.get("osm3s", {}).get("timestamp_osm_base", ""))
                for element in data["elements"]:
                    combined[(element["type"], element["id"])] = element
        data = {"osm3s": {"timestamp_osm_base": timestamp}, "elements": list(combined.values())}
        (raw / f"{kind}.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    builder.BOUNDS = BOUNDS
    builder.build(json.loads((raw / "roads.json").read_text(encoding="utf-8")),
                  json.loads((raw / "places.json").read_text(encoding="utf-8")), output)
    # Include OSM alternative names and English search terms for major stations.
    place_file = output / "places.json"
    places = json.loads(place_file.read_text(encoding="utf-8"))
    for element in json.loads((raw / "places.json").read_text(encoding="utf-8"))["elements"]:
        tags = element.get("tags", {})
        if tags.get("iata") == "HEL" or tags.get("uic_ref") in ("1000001", "1001332"):
            original = next((p for p in places if p[2] == tags.get("name")), None)
            aliases = [tags.get("name:en"), tags.get("alt_name")]
            if tags.get("uic_ref") == "1000001":
                # OSM has the Finnish alt_name; this English phrase helps search.
                aliases.append("Helsinki Central Railway Station")
            if tags.get("uic_ref") == "1001332" and tags.get("name:en"):
                aliases.append(tags["name:en"] + " railway station")
            for alias in aliases:
                if original and alias and not any(p[2] == alias for p in places):
                    places.append([original[0], original[1], alias, original[3]])
    place_file.write_text(json.dumps(places, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("raw", type=Path, help="Scratch directory for Overpass exports")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "public" / "helsinki")
    args = parser.parse_args()
    main(args.raw, args.output)
