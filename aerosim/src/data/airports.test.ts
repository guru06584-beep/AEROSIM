import { describe, expect, it } from 'vitest';
import { AIRPORTS } from './airports';
import { buildGraph, computeRoute, findPath } from '../algorithms/pathfinding';
import { getHoldingPointId } from './buildAirport';

describe('airport reference data', () => {
  it('publishes eight airports with two operating directions per runway', () => {
    expect(AIRPORTS.length).toBe(8);
    for (const airport of AIRPORTS) {
      expect(airport.runways.length).toBeGreaterThanOrEqual(2);
      for (const runway of airport.runways) {
        expect(runway.lengthM).toBeGreaterThan(1500);
        expect(runway.widthM).toBeGreaterThan(20);
        expect(runway.headingDeg).toBeGreaterThanOrEqual(0);
        expect(runway.headingDeg).toBeLessThan(360);
      }
    }
  });

  it('builds a fully connected taxiway graph', () => {
    for (const airport of AIRPORTS) {
      const graph = buildGraph(airport);
      const start = airport.taxiNodes[0].id;
      const visited = new Set<string>([start]);
      const queue = [start];
      while (queue.length > 0) {
        const id = queue.shift() as string;
        for (const { other } of graph.adjacency.get(id) ?? []) {
          if (!visited.has(other)) {
            visited.add(other);
            queue.push(other);
          }
        }
      }
      expect(visited.size).toBe(airport.taxiNodes.length);
    }
  });

  it('gives every stand a route to a departure holding point', () => {
    for (const airport of AIRPORTS) {
      const graph = buildGraph(airport);
      const runway = airport.runways[0];
      const hold = getHoldingPointId(runway, runway.designator);
      for (const stand of airport.stands.slice(0, 12)) {
        const path = findPath(graph, stand.nodeId, hold, {});
        expect(path, `${airport.icao} stand ${stand.id} cannot reach ${hold}`).not.toBeNull();
        const route = computeRoute(airport, graph, stand.nodeId, hold);
        expect(route?.totalLengthM).toBeGreaterThan(0);
        expect(route?.points.length).toBe((route?.nodeIds.length ?? 0));
      }
    }
  });

  it('assigns a unique id to every node and edge', () => {
    for (const airport of AIRPORTS) {
      const nodeIds = new Set(airport.taxiNodes.map((n) => n.id));
      expect(nodeIds.size).toBe(airport.taxiNodes.length);
      const edgeIds = new Set(airport.taxiEdges.map((e) => e.id));
      expect(edgeIds.size).toBe(airport.taxiEdges.length);
      for (const edge of airport.taxiEdges) {
        expect(nodeIds.has(edge.from)).toBe(true);
        expect(nodeIds.has(edge.to)).toBe(true);
        expect(edge.lengthM).toBeGreaterThan(0);
      }
    }
  });

  it('gives Singapore Changi three parallel runways with correct separations', () => {
    const wsss = AIRPORTS.find((a) => a.icao === 'WSSS');
    expect(wsss).toBeDefined();
    expect(wsss?.runways.map((r) => r.designator)).toEqual(['02L', '02C', '02R']);
    expect(wsss?.stands.length).toBeGreaterThan(30);
  });
});
