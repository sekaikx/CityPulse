"""Convert Overpass river geometry to clipped GeoJSON."""
import json
import sys
from pathlib import Path

BOX = [-0.205, 51.468, -0.045, 51.553]
QUERY = '[out:json][timeout:30];(way[waterway=riverbank](51.468,-0.205,51.553,-0.045);relation[waterway=riverbank](51.468,-0.205,51.553,-0.045);way[natural=water][water=river](51.468,-0.205,51.553,-0.045);relation[natural=water][water=river](51.468,-0.205,51.553,-0.045););out geom;'

def coords(geometry):
    return [(p["lon"], p["lat"]) for p in geometry if p]

def rings(parts):
    parts = [p for p in parts if len(p) > 1]
    result = []
    while parts:
        ring = parts.pop()
        while ring[0] != ring[-1]:
            for i, p in enumerate(parts):
                if p[0] == ring[-1]:
                    ring.extend(p[1:])
                elif p[-1] == ring[-1]:
                    ring.extend(reversed(p[:-1]))
                else:
                    continue
                parts.pop(i)
                break
            else:
                break
        if len(ring) >= 4 and ring[0] == ring[-1]:
            result.append(ring[:-1])
    return result

def clip(poly):
    for axis, value, sign in [(0, BOX[0], 1), (0, BOX[2], -1), (1, BOX[1], 1), (1, BOX[3], -1)]:
        out = []
        if not poly: break
        a = poly[-1]
        for b in poly:
            ai, bi = (a[axis]-value)*sign >= 0, (b[axis]-value)*sign >= 0
            if ai != bi:
                t = (value-a[axis])/(b[axis]-a[axis])
                out.append(tuple(a[j]+t*(b[j]-a[j]) for j in range(2)))
            if bi: out.append(b)
            a = b
        poly = out
    if len(poly) < 3: return []
    return [list(p) for p in poly + [poly[0]]]

def build(data):
    features = []
    for e in data["elements"]:
        if e["type"] == "way":
            outer = rings([coords(e.get("geometry", []))])
        else:
            outer = rings([coords(m.get("geometry", [])) for m in e.get("members", []) if m.get("role") == "outer"])
        for ring in outer:
            polygon = clip(ring)
            if polygon:
                features.append({"type":"Feature","properties":{},"geometry":{"type":"Polygon","coordinates":[polygon]}})
    return {"type":"FeatureCollection","features":features}

if __name__ == "__main__":
    if sys.argv[1] == "--fetch":
        import urllib.request, urllib.parse
        req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data":QUERY}).encode(), headers={"User-Agent":"WorldSignalMap/1.0"})
        with urllib.request.urlopen(req, timeout=60) as response:
            data = json.load(response)
    else:
        data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    target = Path(__file__).resolve().parents[1] / "public" / "water.json"
    target.write_text(json.dumps(build(data), separators=(",", ":")), encoding="utf-8")
