"""Download the Overpass exports used by build_streets.py."""
import argparse
import json
import urllib.parse
import urllib.request
from pathlib import Path

ROADS = "motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|road"
BOX = "51.468,-0.205,51.553,-0.045"
ROAD_QUERY = f"""[out:json][timeout:180];
way[highway~"^({ROADS})$"][access!~"^(private|no|customers|destination|delivery|permit|agricultural|forestry)$"][motor_vehicle!~"^(private|no|customers|destination|delivery|permit)$"][motorcar!~"^(private|no|customers|destination|delivery|permit)$"]({BOX});
out body geom;"""
PLACE_QUERY = f"""[out:json][timeout:90];(
nwr[amenity~"^(hospital|clinic|theatre|cinema|library|university|townhall|place_of_worship)$"][name]({BOX});
nwr[railway~"^(station|halt|subway_entrance)$"][name]({BOX});
nwr[tourism~"^(attraction|museum|gallery|viewpoint)$"][name]({BOX});
nwr[historic][name]({BOX});
nwr[leisure=park][name]({BOX});
);out center;"""

def fetch(output):
    output.mkdir(parents=True, exist_ok=True)
    for name, query in [("roads", ROAD_QUERY), ("places", PLACE_QUERY)]:
        for host in ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]:
            try:
                request = urllib.request.Request(host, data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": "WorldSignalMap/1.0 (London street data export)"})
                with urllib.request.urlopen(request, timeout=200) as response:
                    data = response.read()
                parsed = json.loads(data)
                if "remark" in parsed:
                    raise RuntimeError(parsed["remark"])
                (output / (name + ".json")).write_bytes(data)
                print(name, len(parsed["elements"]), parsed.get("osm3s"))
                break
            except Exception as error:
                print(host, error)
        else:
            raise RuntimeError(f"Could not download {name}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path, help="Directory for raw Overpass JSON")
    fetch(parser.parse_args().output)
