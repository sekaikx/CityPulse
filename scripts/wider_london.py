"""Create a compact road graph from Geofabrik's Greater London PBF. Requires osmium."""
from collections import Counter
from pathlib import Path
import sys, json, gzip, math
import osmium
from build_streets import SPEED, BLOCKED, speed

PBF=sys.argv[1]
out=Path(__file__).resolve().parents[1]/'public'/'london'
out.mkdir(exist_ok=True)
box=[-0.5,51.35,0.18,51.635]
points,ways,places,shared={},[],{},Counter()
def valid(x,y):
    return box[0]<=x<=box[2] and box[1]<=y<=box[3]

def landmark(t):
    if not t.get('name'): return
    if t.get('amenity')=='hospital': return 'hospital'
    if t.get('railway') in ('station','halt','subway_entrance'): return 'station'
    if (t.get('place') in ('town','suburb','neighbourhood','city','village')
        or t.get('aeroway') in ('terminal','aerodrome') or t.get('leisure') in ('park','stadium')
        or t.get('tourism') in ('attraction','museum','gallery','viewpoint')
        or t.get('amenity') in ('theatre','townhall','university','cinema','library')
        or t.get('shop')=='mall'): return 'landmark'

def add(x,y,t,k):
    if valid(x,y):
        name=t.get('name')
        places.setdefault((name.casefold(),k),[round(x,7),round(y,7),name,k])

class Export(osmium.SimpleHandler):
    def node(self,n):
        if 'name' not in n.tags: return
        k=landmark(n.tags)
        if k: add(n.location.lon,n.location.lat,n.tags,k)
    def way(self,w):
        if 'highway' not in w.tags and 'name' not in w.tags: return
        t=dict(w.tags)
        k=landmark(t)
        if k:
            xy=[(n.lon,n.lat) for n in w.nodes if n.location.valid()]
            if xy:
                x,y=zip(*xy)
                add((min(x)+max(x))/2,(min(y)+max(y))/2,t,k)
        road=t.get('highway')
        if road not in SPEED: return
        if road=='service' and (not t.get('name') or t.get('service') in ('driveway','parking_aisle')): return
        access=next((t[key] for key in ('motorcar','motor_vehicle','vehicle','access') if key in t),'')
        if access in BLOCKED or (t.get('bus')=='designated' and access not in ('yes','designated','permissive')):return
        d=t.get('oneway','').lower()
        one=int(d not in ('no','0','false') and (d in ('yes','1','true','-1','reverse') or t.get('junction')=='roundabout' or road=='motorway'))
        part=[]
        def flush():
            if len(part)>1:
                if d in ('-1','reverse'):part.reverse()
                shared.update(part)
                ways.append((part,[t.get('name',t.get('ref','')),speed(t,road),one,road]))
        for n in w.nodes:
            if n.location.valid() and valid(n.lon,n.lat):
                points[n.ref]=(n.lon,n.lat)
                part.append(n.ref)
            else:
                flush()
                part=[]
        flush()

with osmium.io.Reader(PBF) as f:date=f.header().get('osmosis_replication_timestamp')
Export().apply_file(PBF,locations=True,idx='flex_mem')
ids,edges,nodes={},[],[]
def index(n):
    if n not in ids:
        ids[n]=len(nodes)
        nodes.append(points[n])
    return ids[n]
def simplify(v):
    # Keep every junction. Bound straight-line approximation error on other road sections.
    if len(v)<=2:return v
    ax,ay=points[v[0]]
    bx,by=points[v[-1]]
    dx,dy=(bx-ax)*69300,(by-ay)*111195
    if math.hypot(dx,dy)>160:split=len(v)//2
    else:
        split=None
        worst=5
        for i,n in enumerate(v[1:-1],1):
            x,y=points[n]
            x,y=(x-ax)*69300,(y-ay)*111195
            t=max(0,min(1,(x*dx+y*dy)/(dx**2+dy**2 or 1)))
            err=math.hypot(x-dx*t,y-dy*t)
            if err>worst:worst,split=err,i
    return simplify(v[:split+1])[:-1]+simplify(v[split:]) if split else [v[0],v[-1]]
for v,tags in ways:
    last=0
    for i in range(1,len(v)):
        if i==len(v)-1 or shared[v[i]]>1:
            path=simplify(v[last:i+1])
            edges.extend([index(a),index(b),*tags] for a,b in zip(path,path[1:]) if a!=b)
            last=i
# Preserve landmarks represented by relations in the original central extract.
for entry in json.loads((out.parent/"places.json").read_text(encoding="utf-8")):
    places.setdefault((entry[2].casefold(),entry[3]),entry)
for name,data in [('streets',dict(bounds=box,date=date,nodes=nodes,edges=edges)),('places',list(places.values()))]:
    (out/(name+'.bin')).write_bytes(gzip.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=6,mtime=0))
print(date, len(nodes),len(edges),len(places))
