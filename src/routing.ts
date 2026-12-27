/** Directed road routing over the supplied OSM street segments. Coordinates are [lon, lat]. */
export type Point = [number, number];
export type Streets = {
  date: string;
  bounds: [number, number, number, number];
  nodes: Point[];
  edges: [number, number, string, number, number, string][];
};

const RAD = Math.PI / 180;
const EARTH = 6371000;

function streetName(name: string): string {
  return name
    .normalize("NFKC")
    .toLocaleLowerCase("en-GB")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const d = dx * dx + dy * dy;
  if (!d) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / d),
  );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function segmentDistance(a: Point, b: Point, c: Point, d: Point): number {
  const cross = (p: Point, q: Point, r: Point) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const abC = cross(a, b, c),
    abD = cross(a, b, d),
    cdA = cross(c, d, a),
    cdB = cross(c, d, b);
  if (
    ((abC < 0 && abD > 0) || (abC > 0 && abD < 0)) &&
    ((cdA < 0 && cdB > 0) || (cdA > 0 && cdB < 0))
  )
    return 0;
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

function distance(a: Point, b: Point): number {
  const dLat = (b[1] - a[1]) * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

type Entry = [number, number]; // seconds, node

class MinHeap {
  private items: Entry[] = [];
  private before(a: Entry, b: Entry): boolean {
    return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  }
  push(item: Entry): void {
    let i = this.items.length;
    this.items.push(item);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.before(item, this.items[parent])) break;
      this.items[i] = this.items[parent];
      i = parent;
    }
    this.items[i] = item;
  }
  pop(): Entry | undefined {
    if (!this.items.length) return undefined;
    const first = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length) {
      let i = 0;
      while (i * 2 + 1 < this.items.length) {
        let child = i * 2 + 1;
        if (
          child + 1 < this.items.length &&
          this.before(this.items[child + 1], this.items[child])
        )
          child++;
        if (!this.before(this.items[child], last)) break;
        this.items[i] = this.items[child];
        i = child;
      }
      this.items[i] = last;
    }
    return first;
  }
}

export class Network {
  private data: Streets;
  private outgoing: number[][];
  private incident: number[][];
  private lengths: Float64Array;
  private times: Float64Array;
  private xy: Point[];
  private scaleX: number;
  private origin: Point;
  private grid = new Map<string, number[]>();
  private snapEdges: number[] = [];
  private namedEdges = new Map<string, number[]>();
  private pinGrid: Map<string, number[]> | null = null;
  private pinNodes = new Set<number>();
  private cell = 180;

  constructor(data: Streets) {
    this.data = data;
    const n = data.nodes.length;
    this.outgoing = Array.from({ length: n }, () => []);
    this.incident = Array.from({ length: n }, () => []);
    this.lengths = new Float64Array(data.edges.length);
    this.times = new Float64Array(data.edges.length);
    this.origin = data.nodes[0] ?? [0, 0];
    this.scaleX = EARTH * RAD * Math.cos(this.origin[1] * RAD);
    this.xy = data.nodes.map((p) => this.project(p));
    // Union-find identifies the main connected road network for snapping.
    const parent = Int32Array.from({ length: n }, (_, i) => i);
    const size = new Int32Array(n).fill(1);
    const root = (v: number): number => {
      while (parent[v] !== v) {
        parent[v] = parent[parent[v]];
        v = parent[v];
      }
      return v;
    };
    data.edges.forEach(([a, b, , speed, oneWay], id) => {
      if (
        !Number.isInteger(a) ||
        !Number.isInteger(b) ||
        a < 0 ||
        b < 0 ||
        a >= n ||
        b >= n ||
        a === b
      )
        return;
      const length = distance(data.nodes[a], data.nodes[b]);
      if (!Number.isFinite(length) || length <= 0) return;
      this.outgoing[a].push(id);
      if (!oneWay) this.outgoing[b].push(id);
      this.incident[a].push(id);
      this.incident[b].push(id);
      this.lengths[id] = length;
      const name = streetName(data.edges[id][2]);
      if (name) {
        const list = this.namedEdges.get(name);
        if (list) list.push(id);
        else this.namedEdges.set(name, [id]);
      }
      this.times[id] =
        this.lengths[id] /
        (Math.max(1, Number.isFinite(speed) && speed > 0 ? speed : 30) / 3.6);
      let x = root(a),
        y = root(b);
      if (x !== y) {
        if (size[x] < size[y]) [x, y] = [y, x];
        parent[y] = x;
        size[x] += size[y];
      }
    });
    let main = 0;
    for (let i = 1; i < n; i++) if (size[root(i)] > size[root(main)]) main = i;
    data.edges.forEach(([a, b], id) => {
      if (!this.lengths[id] || root(a) !== root(main) || root(b) !== root(main))
        return;
      this.snapEdges.push(id);
      const p = this.xy[a],
        q = this.xy[b];
      const x0 = Math.floor(Math.min(p[0], q[0]) / this.cell),
        x1 = Math.floor(Math.max(p[0], q[0]) / this.cell);
      const y0 = Math.floor(Math.min(p[1], q[1]) / this.cell),
        y1 = Math.floor(Math.max(p[1], q[1]) / this.cell);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const key = `${x},${y}`;
          const bucket = this.grid.get(key);
          if (bucket) bucket.push(id);
          else this.grid.set(key, [id]);
        }
    });
  }

  private project(p: Point): Point {
    return [
      (p[0] - this.origin[0]) * this.scaleX,
      (p[1] - this.origin[1]) * EARTH * RAD,
    ];
  }

  nearest(p: Point): { node: number; edge: number; meters: number } {
    if (!this.snapEdges.length)
      throw new Error("The network has no road segments");
    const q = this.project(p);
    let best = Infinity,
      edge = -1,
      node = -1;
    const seen = new Set<number>();
    const consider = (id: number): void => {
      if (seen.has(id)) return;
      seen.add(id);
      const [a, b] = this.data.edges[id];
      const u = this.xy[a],
        v = this.xy[b];
      const dx = v[0] - u[0],
        dy = v[1] - u[1];
      const t = Math.max(
        0,
        Math.min(
          1,
          ((q[0] - u[0]) * dx + (q[1] - u[1]) * dy) / (dx * dx + dy * dy),
        ),
      );
      const d = Math.hypot(q[0] - u[0] - t * dx, q[1] - u[1] - t * dy);
      if (d < best || (d === best && id < edge)) {
        best = d;
        edge = id;
        node =
          Math.hypot(q[0] - u[0], q[1] - u[1]) <=
          Math.hypot(q[0] - v[0], q[1] - v[1])
            ? a
            : b;
      }
    };
    const cx = Math.floor(q[0] / this.cell),
      cy = Math.floor(q[1] / this.cell);
    for (let r = 0; r <= 12; r++) {
      for (let x = cx - r; x <= cx + r; x++)
        for (let y = cy - r; y <= cy + r; y++) {
          if (r && x !== cx - r && x !== cx + r && y !== cy - r && y !== cy + r)
            continue;
          for (const id of this.grid.get(`${x},${y}`) ?? []) consider(id);
        }
      const boundary = Math.min(
        q[0] - (cx - r) * this.cell,
        (cx + r + 1) * this.cell - q[0],
        q[1] - (cy - r) * this.cell,
        (cy + r + 1) * this.cell - q[1],
      );
      if (best <= boundary) return { node, edge, meters: best };
    }
    for (const id of this.snapEdges) consider(id);
    return { node, edge, meters: best };
  }

  /** Build the largest strongly connected component lazily using Kosaraju's algorithm. */
  private preparePins(): void {
    if (this.pinGrid) return;
    const n = this.data.nodes.length;
    const seen = new Uint8Array(n);
    const finish: number[] = [];
    for (let start = 0; start < n; start++) {
      if (seen[start] || !this.outgoing[start].length) continue;
      const stack = [start],
        cursors = [0];
      seen[start] = 1;
      while (stack.length) {
        const i = stack.length - 1,
          v = stack[i];
        if (cursors[i] >= this.outgoing[v].length) {
          finish.push(v);
          stack.pop();
          cursors.pop();
          continue;
        }
        const id = this.outgoing[v][cursors[i]++];
        const [a, b] = this.data.edges[id];
        const next = a === v ? b : a;
        if (!seen[next]) {
          seen[next] = 1;
          stack.push(next);
          cursors.push(0);
        }
      }
    }
    const assigned = new Uint8Array(n);
    let largest: number[] = [];
    for (let i = finish.length - 1; i >= 0; i--) {
      const start = finish[i];
      if (assigned[start]) continue;
      const stack = [start],
        members: number[] = [];
      assigned[start] = 1;
      while (stack.length) {
        const v = stack.pop()!;
        members.push(v);
        for (const id of this.incident[v]) {
          const [a, b, , , oneWay] = this.data.edges[id];
          if (oneWay && b !== v) continue;
          const next = a === v ? b : a;
          if (!assigned[next]) {
            assigned[next] = 1;
            stack.push(next);
          }
        }
      }
      if (members.length > largest.length) largest = members;
    }
    // Small synthetic or entirely one-way graphs may have no useful SCC.
    // In that case use the largest weak component, as nearest() does.
    const weak = new Set<number>();
    for (const id of this.snapEdges) {
      const [a, b] = this.data.edges[id];
      weak.add(a);
      weak.add(b);
    }
    const minimum = Math.max(2, Math.min(32, Math.ceil(weak.size * 0.01)));
    this.pinNodes = largest.length >= minimum ? new Set(largest) : weak;
    this.pinGrid = new Map<string, number[]>();
    for (const v of this.pinNodes) {
      const [x, y] = this.xy[v];
      const key = `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`;
      const bucket = this.pinGrid.get(key);
      if (bucket) bucket.push(v);
      else this.pinGrid.set(key, [v]);
    }
  }

  /** Snap a trip endpoint to the nearest node in the main routable component. */
  pin(p: Point): { node: number; edge: number; meters: number } {
    this.preparePins();
    if (!this.pinGrid?.size)
      throw new Error("The network has no road segments");
    const q = this.project(p);
    let best = Infinity,
      node = -1;
    const consider = (v: number): void => {
      const d = Math.hypot(q[0] - this.xy[v][0], q[1] - this.xy[v][1]);
      if (d < best || (d === best && v < node)) {
        best = d;
        node = v;
      }
    };
    const cx = Math.floor(q[0] / this.cell),
      cy = Math.floor(q[1] / this.cell);
    for (let r = 0; r <= 12; r++) {
      for (let x = cx - r; x <= cx + r; x++)
        for (let y = cy - r; y <= cy + r; y++) {
          if (r && x !== cx - r && x !== cx + r && y !== cy - r && y !== cy + r)
            continue;
          for (const v of this.pinGrid.get(`${x},${y}`) ?? []) consider(v);
        }
      const boundary = Math.min(
        q[0] - (cx - r) * this.cell,
        (cx + r + 1) * this.cell - q[0],
        q[1] - (cy - r) * this.cell,
        (cy + r + 1) * this.cell - q[1],
      );
      if (best <= boundary) break;
    }
    if (node < 0 || best > this.cell * 12)
      for (const v of this.pinNodes) consider(v);
    let edge = -1,
      edgeDistance = Infinity;
    for (const id of this.incident[node]) {
      const [a, b] = this.data.edges[id];
      if (!this.pinNodes.has(a) || !this.pinNodes.has(b)) continue;
      const d = pointSegmentDistance(q, this.xy[a], this.xy[b]);
      if (d < edgeDistance || (d === edgeDistance && id < edge)) {
        edgeDistance = d;
        edge = id;
      }
    }
    return { node, edge, meters: best };
  }

  /** Return all directed edge IDs along the selected physical section. */
  section(edge: number, wholeStreet = false): number[] {
    const selected = this.data.edges[edge];
    if (!selected || !this.lengths[edge]) return [];
    const result = new Set<number>([edge]);
    const name = streetName(selected[2]);
    if (wholeStreet && name) {
      // Parallel carriageways often have no shared OSM nodes. Follow same-name
      // segments within 45 m transitively, keeping distant namesakes separate.
      const candidates = new Set(this.namedEdges.get(name) ?? []);
      const queue = [edge];
      candidates.delete(edge);
      for (let i = 0; i < queue.length; i++) {
        const [a, b] = this.data.edges[queue[i]];
        const p = this.xy[a],
          q = this.xy[b];
        for (const id of candidates) {
          const [u, v] = this.data.edges[id];
          const r = this.xy[u],
            s = this.xy[v];
          const gapX = Math.max(
            0,
            Math.min(p[0], q[0]) - Math.max(r[0], s[0]),
            Math.min(r[0], s[0]) - Math.max(p[0], q[0]),
          );
          const gapY = Math.max(
            0,
            Math.min(p[1], q[1]) - Math.max(r[1], s[1]),
            Math.min(r[1], s[1]) - Math.max(p[1], q[1]),
          );
          if (gapX > 45 || gapY > 45 || segmentDistance(p, q, r, s) > 45)
            continue;
          candidates.delete(id);
          result.add(id);
          queue.push(id);
        }
      }
    } else {
      const queue: [number, number][] = [
        [selected[0], selected[1]],
        [selected[1], selected[0]],
      ];
      const visited = new Set<string>();
      for (let i = 0; i < queue.length; i++) {
        const [v, previous] = queue[i];
        const key = `${v}:${previous}`;
        if (visited.has(key)) continue;
        visited.add(key);
        const neighbors = new Set<number>();
        for (const id of this.incident[v]) {
          const [a, b] = this.data.edges[id];
          neighbors.add(a === v ? b : a);
          if ((a === v ? b : a) === previous) result.add(id);
        }
        if (neighbors.size !== 2) continue;
        for (const next of neighbors)
          if (next !== previous) queue.push([next, v]);
      }
    }
    return [...result].sort((a, b) => a - b);
  }

  private search(
    from: number,
    targets: Set<number>,
    blocked: Set<number>,
  ): {
    costs: Float64Array;
    meters: Float64Array;
    prevEdge: Int32Array;
    prevNode: Int32Array;
  } {
    const n = this.data.nodes.length;
    const costs = new Float64Array(n).fill(Infinity);
    const meters = new Float64Array(n).fill(Infinity);
    const prevEdge = new Int32Array(n).fill(-1);
    const prevNode = new Int32Array(n).fill(-1);
    if (!Number.isInteger(from) || from < 0 || from >= n)
      return { costs, meters, prevEdge, prevNode };
    const remaining = new Set(
      [...targets].filter((v) => Number.isInteger(v) && v >= 0 && v < n),
    );
    if (!remaining.size) return { costs, meters, prevEdge, prevNode };
    const heap = new MinHeap();
    costs[from] = 0;
    meters[from] = 0;
    heap.push([0, from]);
    for (let entry = heap.pop(); entry; entry = heap.pop()) {
      const [cost, v] = entry;
      if (cost !== costs[v]) continue;
      remaining.delete(v);
      if (!remaining.size) break;
      for (const id of this.outgoing[v]) {
        if (blocked.has(id)) continue;
        const [a, b] = this.data.edges[id];
        const next = a === v ? b : a;
        const candidate = cost + this.times[id];
        if (candidate < costs[next]) {
          costs[next] = candidate;
          meters[next] = meters[v] + this.lengths[id];
          prevEdge[next] = id;
          prevNode[next] = v;
          heap.push([candidate, next]);
        }
      }
    }
    return { costs, meters, prevEdge, prevNode };
  }

  /** Fastest travel time and corresponding distance from one node to each destination. */
  access(
    from: number,
    destinations: number[],
    blocked: Set<number>,
  ): { seconds: number; meters: number }[] {
    const { costs, meters } = this.search(from, new Set(destinations), blocked);
    return destinations.map((v) =>
      Number.isInteger(v) && v >= 0 && v < costs.length
        ? { seconds: costs[v], meters: meters[v] }
        : { seconds: Infinity, meters: Infinity },
    );
  }

  route(
    from: number,
    to: number,
    blocked: Set<number>,
  ): {
    points: Point[];
    meters: number;
    seconds: number;
    edges: number[];
  } | null {
    const n = this.data.nodes.length;
    if (!Number.isInteger(to) || to < 0 || to >= n) return null;
    const { costs, meters, prevEdge, prevNode } = this.search(
      from,
      new Set([to]),
      blocked,
    );
    if (!Number.isFinite(costs[to])) return null;
    const edges: number[] = [],
      nodes: number[] = [to];
    for (let v = to; v !== from; v = prevNode[v]) {
      const id = prevEdge[v];
      edges.push(id);
      nodes.push(prevNode[v]);
    }
    edges.reverse();
    nodes.reverse();
    return {
      points: nodes.map((i) => this.data.nodes[i]),
      meters: meters[to],
      seconds: costs[to],
      edges,
    };
  }
}
