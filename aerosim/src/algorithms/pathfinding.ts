import type { Airport, RoutePlan, TaxiEdge, TaxiNode, Vec2 } from '../types';
import { v } from './geometry';

export interface PathOptions {
  /** Taxiway segments unavailable to all traffic. */
  closedEdgeIds?: string[];
  closedRunwayIds?: string[];
  /** Additional per-edge cost multiplier, e.g. congestion weighting. */
  edgePenalty?: Record<string, number>;
  /** Extra cost for a segment that crosses a runway. */
  runwayCrossingPenaltyM?: number;
  /** Extra distance cost penalty, metres (used to model congestion). */
  extraCostM?: number;
  /** Node the aircraft must not immediately enter (its current segment tail). */
  avoidNodeIds?: string[];
}

interface HeapItem {
  id: string;
  cost: number;
}

class MinHeap {
  private items: HeapItem[] = [];

  push(item: HeapItem): void {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].cost <= this.items[i].cost) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }

  pop(): HeapItem | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop() as HeapItem;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let smallest = i;
        if (l < this.items.length && this.items[l].cost < this.items[smallest].cost) smallest = l;
        if (r < this.items.length && this.items[r].cost < this.items[smallest].cost) smallest = r;
        if (smallest === i) break;
        [this.items[i], this.items[smallest]] = [this.items[smallest], this.items[i]];
        i = smallest;
      }
    }
    return top;
  }

  get size(): number {
    return this.items.length;
  }
}

export interface Graph {
  nodeById: Map<string, TaxiNode>;
  adjacency: Map<string, { edge: TaxiEdge; other: string }[]>;
}

export function buildGraph(airport: Airport): Graph {
  const nodeById = new Map(airport.taxiNodes.map((n) => [n.id, n]));
  const adjacency = new Map<string, { edge: TaxiEdge; other: string }[]>();
  for (const node of airport.taxiNodes) adjacency.set(node.id, []);
  for (const edge of airport.taxiEdges) {
    if (!adjacency.has(edge.from) || !adjacency.has(edge.to)) continue;
    adjacency.get(edge.from)?.push({ edge, other: edge.to });
    adjacency.get(edge.to)?.push({ edge, other: edge.from });
  }
  return { nodeById, adjacency };
}

function edgeCost(edge: TaxiEdge, opts: PathOptions): number {
  let cost = edge.lengthM;
  if (opts.extraCostM) cost += opts.extraCostM;
  if (opts.edgePenalty?.[edge.id]) cost *= opts.edgePenalty[edge.id];
  if (edge.crossesRunways.length > 0) {
    cost += opts.runwayCrossingPenaltyM ?? (edge.crossesRunways.length > 1 ? 900 : 500);
  }
  return cost;
}

export function isEdgeUsable(edge: TaxiEdge, opts: PathOptions): boolean {
  if (opts.closedEdgeIds?.includes(edge.id)) return false;
  if (edge.crossesRunways.length > 0) {
    for (const rwy of edge.crossesRunways) {
      if (opts.closedRunwayIds?.includes(rwy) && edge.kind !== 'runway') {
        // A closed runway still blocks its surface.
        return false;
      }
    }
  }
  return true;
}

/**
 * Dijkstra search over the airport taxi network.
 * Returns the cheapest node sequence from `startId` to `goalId`.
 */
export function findPath(
  graph: Graph,
  startId: string,
  goalId: string,
  opts: PathOptions = {},
): { nodeIds: string[]; edgeIds: string[]; cost: number } | null {
  if (startId === goalId) return { nodeIds: [startId], edgeIds: [], cost: 0 };
  if (!graph.nodeById.has(startId) || !graph.nodeById.has(goalId)) return null;

  const dist = new Map<string, number>();
  const prev = new Map<string, { node: string; edge: TaxiEdge }>();
  const heap = new MinHeap();
  const settled = new Set<string>();

  dist.set(startId, 0);
  heap.push({ id: startId, cost: 0 });

  while (heap.size > 0) {
    const current = heap.pop() as HeapItem;
    if (settled.has(current.id)) continue;
    settled.add(current.id);
    if (current.id === goalId) break;

    for (const { edge, other } of graph.adjacency.get(current.id) ?? []) {
      if (settled.has(other)) continue;
      if (!isEdgeUsable(edge, opts)) continue;
      if (opts.avoidNodeIds?.includes(other) && other !== goalId) continue;
      const next = current.cost + edgeCost(edge, opts);
      if (next < (dist.get(other) ?? Infinity)) {
        dist.set(other, next);
        prev.set(other, { node: current.id, edge });
        heap.push({ id: other, cost: next });
      }
    }
  }

  if (!dist.has(goalId)) return null;

  const nodeIds: string[] = [goalId];
  const edgeIds: string[] = [];
  let cursor = goalId;
  while (cursor !== startId) {
    const p = prev.get(cursor);
    if (!p) return null;
    edgeIds.unshift(p.edge.id);
    nodeIds.unshift(p.node);
    cursor = p.node;
  }
  return { nodeIds, edgeIds, cost: dist.get(goalId) as number };
}

/**
 * Route helper that produces the shared `RoutePlan` consumed by TaxiSim,
 * the map renderer and the flight state.
 */
export function computeRoute(
  airport: Airport,
  graph: Graph,
  fromNodeId: string,
  toNodeId: string,
  opts: PathOptions = {},
  reason = 'Shortest available route',
): RoutePlan | null {
  const path = findPath(graph, fromNodeId, toNodeId, opts);
  if (!path) return null;
  const points: Vec2[] = path.nodeIds.map((id) => {
    const n = graph.nodeById.get(id) as TaxiNode;
    return { x: n.x, y: n.y };
  });
  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + v.dist(points[i - 1], points[i]));
  }
  return {
    nodeIds: path.nodeIds,
    edgeIds: path.edgeIds,
    points,
    cumulative,
    totalLengthM: cumulative[cumulative.length - 1],
    cost: path.cost,
    computedAt: 0,
    reason,
  };
}

/** Nearest node that matches a predicate — used for stand / runway selection. */
export function nearestNode(
  airport: Airport,
  predicate: (node: TaxiNode) => boolean,
  from: Vec2,
): TaxiNode | null {
  let best: TaxiNode | null = null;
  let bestD = Infinity;
  for (const node of airport.taxiNodes) {
    if (!predicate(node)) continue;
    const d = v.dist(node, from);
    if (d < bestD) {
      bestD = d;
      best = node;
    }
  }
  return best;
}

export function sampleRoute(route: RoutePlan, distanceM: number): { point: Vec2; headingDeg: number } {
  const d = Math.max(0, Math.min(route.totalLengthM, distanceM));
  let i = 1;
  while (i < route.cumulative.length - 1 && route.cumulative[i] < d) i++;
  const p0 = route.points[i - 1];
  const p1 = route.points[i];
  const segStart = route.cumulative[i - 1];
  const segLen = route.cumulative[i] - segStart;
  const t = segLen === 0 ? 0 : (d - segStart) / segLen;
  const point = v.lerp(p0, p1, t);
  const headingDeg = (Math.atan2(p1.x - p0.x, p1.y - p0.y) * 180) / Math.PI;
  return { point, headingDeg: (headingDeg + 360) % 360 };
}
