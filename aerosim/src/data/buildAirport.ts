import type {
  Airport,
  Building,
  BuildingKind,
  Runway,
  RunwaySurface,
  Stand,
  TaxiEdge,
  TaxiNode,
  TerminalInfo,
  Vec2,
} from '../types';
import {
  headingFromVec,
  headingUnit,
  perpRight,
  rectPolygon,
  segmentIntersectsOrientedRect,
  v,
} from '../algorithms/geometry';

export interface RunwaySeed {
  designator: string;
  reciprocal: string;
  headingDeg: number;
  lengthM: number;
  widthM: number;
  elevationFt: number;
  surface: RunwaySurface;
  ils: boolean;
  slopePercent: number;
  /** Placement along the seed's layout axis, metres. */
  alongM?: number;
  /** Placement across the seed's layout axis, metres (+ = right of axis). */
  lateralM: number;
}

export interface TerminalSeed {
  id: string;
  name: string;
  alongM: number;
  lateralM: number;
  alongLengthM: number;
  depthM: number;
  standsPerSide: number;
  maxWingspanM: number;
  category: Stand['category'];
  remote?: boolean;
  standStart?: number;
}

export interface BuildingSeed {
  id: string;
  name: string;
  kind: BuildingKind;
  alongM: number;
  lateralM: number;
  alongLengthM: number;
  depthM: number;
  rotateDeg?: number;
}

export interface AirportSeed {
  id: string;
  icao: string;
  iata: string;
  name: string;
  city: string;
  country: string;
  elevationFt: number;
  lat: number;
  lon: number;
  magVarDeg: number;
  /** Orientation of the illustrative layout grid (true degrees). */
  axisHeadingDeg: number;
  runways: RunwaySeed[];
  terminals: TerminalSeed[];
  buildings: BuildingSeed[];
  cargoAprons?: { alongM: number; lateralM: number; alongLengthM: number; depthM: number }[];
  note: string;
}

const TAXIWAY_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Build a fully connected airport graph from published runway data plus an
 * illustrative taxiway/apron layout.
 *
 * Runway dimensions, headings and elevations come from published airport data.
 * Parallel taxiways, entry/exit stubs, apron taxilanes and stand geometry are
 * generated: they are geometrically consistent and operationally plausible, but
 * they are NOT surveyed real-world taxiway centrelines. Every airport built here
 * is labelled accordingly in `dataNote`.
 */
export function buildAirport(seed: AirportSeed): Airport {
  const axis = headingUnit(seed.axisHeadingDeg);
  const axisN = perpRight(axis);
  const toXY = (along: number, lateral: number): Vec2 => ({
    x: axis.x * along + axisN.x * lateral,
    y: axis.y * along + axisN.y * lateral,
  });

  const nodes: TaxiNode[] = [];
  const edges: TaxiEdge[] = [];
  const buildings: Building[] = [];
  const stands: Stand[] = [];
  const pavements: Airport['pavements'] = [];

  const nodeById = new Map<string, TaxiNode>();
  const edgeKeys = new Set<string>();

  const addNode = (node: TaxiNode): TaxiNode => {
    if (nodeById.has(node.id)) return nodeById.get(node.id) as TaxiNode;
    nodes.push(node);
    nodeById.set(node.id, node);
    return node;
  };

  const runwayFootprints: { runway: Runway; centre: Vec2; halfLen: number; halfWidth: number }[] = [];

  const addEdge = (
    fromId: string,
    toId: string,
    name: string,
    kind: TaxiEdge['kind'],
    widthM: number,
    opts: { skipCrossCheck?: boolean } = {},
  ): TaxiEdge | null => {
    if (fromId === toId) return null;
    const key = [fromId, toId].sort().join('|') + '|' + name;
    if (edgeKeys.has(key)) return null;
    const a = nodeById.get(fromId);
    const b = nodeById.get(toId);
    if (!a || !b) return null;
    const lengthM = v.dist(a, b);
    if (lengthM < 1) return null;
    const crosses: string[] = [];
    if (!opts.skipCrossCheck) {
      for (const fp of runwayFootprints) {
        if (segmentIntersectsOrientedRect(a, b, fp.centre, fp.runway.headingDeg, fp.halfLen, fp.halfWidth)) {
          crosses.push(fp.runway.id);
        }
      }
    }
    const edge: TaxiEdge = {
      id: `E-${edges.length + 1}-${fromId.replace(/[^a-zA-Z0-9]/g, '')}-${toId.replace(/[^a-zA-Z0-9]/g, '')}`,
      from: fromId,
      to: toId,
      name,
      widthM,
      kind,
      crossesRunways: crosses,
      lengthM,
    };
    edges.push(edge);
    edgeKeys.add(key);
    return edge;
  };

  /* ---------------------------------------------------------------- */
  /* 1. Runways                                                        */
  /* ---------------------------------------------------------------- */
  const runways: Runway[] = seed.runways.map((rs, index) => {
    const centre = toXY(rs.alongM ?? 0, rs.lateralM);
    const dir = headingUnit(rs.headingDeg);
    const runway: Runway = {
      id: `RWY-${rs.designator}`,
      designator: rs.designator,
      reciprocal: rs.reciprocal,
      headingDeg: rs.headingDeg,
      lengthM: rs.lengthM,
      widthM: rs.widthM,
      elevationFt: rs.elevationFt,
      surface: rs.surface,
      start: v.sub(centre, v.scale(dir, rs.lengthM / 2)),
      end: v.add(centre, v.scale(dir, rs.lengthM / 2)),
      ils: rs.ils,
      slopePercent: rs.slopePercent,
      dataQuality: 'reference',
    };
    void index;
    runwayFootprints.push({
      runway,
      centre,
      halfLen: rs.lengthM / 2,
      halfWidth: Math.max(rs.widthM / 2, 25),
    });
    return runway;
  });

  // Terminals first: they decide which side of each runway the parallel
  // taxiway runs on.
  const terminalCentres = seed.terminals.map((t) => toXY(t.alongM, t.lateralM));
  const terminalCentroid =
    terminalCentres.length > 0
      ? v.scale(
          terminalCentres.reduce((acc, p) => v.add(acc, p), { x: 0, y: 0 }),
          1 / terminalCentres.length,
        )
      : { x: 0, y: 0 };

  /* ---------------------------------------------------------------- */
  /* 2. Parallel taxiways (spines) + runway entry holds                */
  /* ---------------------------------------------------------------- */
  interface Spine {
    runway: Runway;
    nodeIds: string[];
    name: string;
    side: number;
  }
  const spines: Spine[] = [];

  runways.forEach((runway, runwayIndex) => {
    const dir = headingUnit(runway.headingDeg);
    const normal = perpRight(dir);
    const centre = v.scale(v.add(runway.start, runway.end), 0.5);
    const towardTerminals = v.sub(terminalCentroid, centre);
    const side = v.dot(towardTerminals, normal) >= 0 ? 1 : -1;
    const spineOffset = runway.widthM / 2 + 150;
    const spineName = TAXIWAY_LETTERS[runwayIndex % TAXIWAY_LETTERS.length];

    const from = v.add(runway.start, v.scale(normal, side * spineOffset));
    const to = v.add(runway.end, v.scale(normal, side * spineOffset));
    const extend = 260;
    const startPoint = v.sub(from, v.scale(dir, extend));
    const endPoint = v.add(to, v.scale(dir, extend));
    const total = v.dist(startPoint, endPoint);
    const count = Math.max(6, Math.ceil(total / 200));
    const nodeIds: string[] = [];

    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = v.lerp(startPoint, endPoint, t);
      const node = addNode({
        id: `SPN-${runway.designator}-${i}`,
        x: p.x,
        y: p.y,
        kind: 'intersection',
        label: spineName,
        runwayId: runway.id,
      });
      nodeIds.push(node.id);
    }

    for (let i = 1; i < nodeIds.length; i++) {
      addEdge(nodeIds[i - 1], nodeIds[i], spineName, 'taxiway', 23);
    }

    spines.push({ runway, nodeIds, name: spineName, side });

    const nearestSpineNode = (p: Vec2): string => {
      let best = nodeIds[0];
      let bestD = Infinity;
      for (const id of nodeIds) {
        const n = nodeById.get(id) as TaxiNode;
        const d = v.dist(n, p);
        if (d < bestD) {
          bestD = d;
          best = id;
        }
      }
      return best;
    };

    // Runway entry/exit stubs. Two of them sit at the thresholds and are the
    // designated holding points for the two operating directions.
    const fractions = [0.015, 0.09, 0.22, 0.44, 0.68, 0.985];
    fractions.forEach((f, i) => {
      const alongPoint = v.lerp(runway.start, runway.end, f);
      const edgePoint = v.add(alongPoint, v.scale(normal, side * (runway.widthM / 2 + 28)));
      const isPrimaryThreshold = i === 0;
      const isReciprocalThreshold = f > 0.9;
      if (isPrimaryThreshold || isReciprocalThreshold) {
        const thumbPoint = v.add(alongPoint, v.scale(normal, side * (runway.widthM / 2 + 42)));
        const designator = isPrimaryThreshold ? runway.designator : runway.reciprocal;
        const hold = addNode({
          id: `HOLD-${runway.designator}-${designator}`,
          x: thumbPoint.x,
          y: thumbPoint.y,
          kind: 'holding',
          label: designator,
          runwayId: runway.id,
          protectsRunwayId: runway.id,
        });
        const spineNode = nearestSpineNode(edgePoint);
        addEdge(spineNode, hold.id, `${spineName}${i + 1}`, 'connector', 23);
        return;
      }
      const entry = addNode({
        id: `ENT-${runway.designator}-${i}`,
        x: edgePoint.x,
        y: edgePoint.y,
        kind: 'runway-entry',
        label: `${spineName}${i + 1}`,
        runwayId: runway.id,
      });
      const spineNode = nearestSpineNode(edgePoint);
      addEdge(spineNode, entry.id, `${spineName}${i + 1}`, 'connector', 23);
    });
  });

  /* ---------------------------------------------------------------- */
  /* 3. Connectors between parallel taxiways                           */
  /* ---------------------------------------------------------------- */
  for (let i = 0; i < spines.length; i++) {
    for (let j = i + 1; j < spines.length; j++) {
      const a = spines[i];
      const b = spines[j];
      const names = ['L1', 'L2', 'L3'];
      [0.08, 0.5, 0.92].forEach((f, k) => {
        const ai = Math.round(f * (a.nodeIds.length - 1));
        const bi = Math.round(f * (b.nodeIds.length - 1));
        addEdge(a.nodeIds[ai], b.nodeIds[bi], names[k], 'connector', 23);
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* 4. Terminals, stands and apron taxilanes                          */
  /* ---------------------------------------------------------------- */
  seed.terminals.forEach((t, terminalIndex) => {
    const centre = toXY(t.alongM, t.lateralM);
    const polygon = rectPolygon(centre, axis, t.alongLengthM, axisN, t.depthM);
    buildings.push({
      id: `BLD-${t.id}`,
      name: t.name,
      kind: 'terminal',
      polygon,
      labelAt: centre,
      dataQuality: 'illustrative',
    });
    pavements.push({
      id: `PAV-${t.id}`,
      polygon: rectPolygon(
        centre,
        axis,
        t.alongLengthM + 90,
        axisN,
        t.depthM + (t.standsPerSide > 0 ? 210 : 40),
      ),
      kind: t.remote ? 'cargo' : 'apron',
    });

    const standStart = t.standStart ?? (terminalIndex + 1) * 100;
    for (const side of [-1, 1]) {
      if (t.standsPerSide === 0) continue;
      const leadNodes: string[] = [];
      const count = t.standsPerSide;
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * (t.alongLengthM / Math.max(count, 1));
        const standPos = v.add(
          v.add(centre, v.scale(axis, offset)),
          v.scale(axisN, side * (t.depthM / 2 + 46)),
        );
        const outward = v.scale(axisN, side);
        const leadPos = v.add(standPos, v.scale(outward, 52));
        const standId = `${t.id}-${standStart + i + (side > 0 ? 0 : 50)}`;
        addNode({
          id: `STD-${standId}`,
          x: standPos.x,
          y: standPos.y,
          kind: 'stand',
          label: standId,
        });
        const lead = addNode({
          id: `LEAD-${standId}`,
          x: leadPos.x,
          y: leadPos.y,
          kind: 'apron',
          label: standId,
        });
        addEdge(`STD-${standId}`, lead.id, `${t.id} APN`, 'apron', 25);
        leadNodes.push(lead.id);
        stands.push({
          id: standId,
          terminalId: t.id,
          x: standPos.x,
          y: standPos.y,
          headingDeg: headingFromVec(v.scale(outward, -1)),
          maxWingspanM: t.maxWingspanM,
          category: t.category,
          nodeId: `STD-${standId}`,
          remote: Boolean(t.remote),
        });
      }
      for (let i = 1; i < leadNodes.length; i++) {
        addEdge(leadNodes[i - 1], leadNodes[i], `${t.id} APN`, 'apron', 25);
      }
      if (leadNodes.length > 0) {
        const spineNodeFor = (p: Vec2): string => {
          let best = spines[0].nodeIds[0];
          let bestD = Infinity;
          for (const spine of spines) {
            for (const id of spine.nodeIds) {
              const n = nodeById.get(id) as TaxiNode;
              const d = v.dist(n, p);
              if (d < bestD) {
                bestD = d;
                best = id;
              }
            }
          }
          return best;
        };
        const first = nodeById.get(leadNodes[0]) as TaxiNode;
        const last = nodeById.get(leadNodes[leadNodes.length - 1]) as TaxiNode;
        addEdge(spineNodeFor(first), leadNodes[0], `${t.id} IN`, 'connector', 23);
        addEdge(spineNodeFor(last), leadNodes[leadNodes.length - 1], `${t.id} OUT`, 'connector', 23);
      }
    }
  });

  /* ---------------------------------------------------------------- */
  /* 5. Named buildings                                                */
  /* ---------------------------------------------------------------- */
  seed.buildings.forEach((b) => {
    const centre = toXY(b.alongM, b.lateralM);
    const rot = b.rotateDeg ?? 0;
    const localAxis = headingUnit(seed.axisHeadingDeg + rot);
    const localN = perpRight(localAxis);
    buildings.push({
      id: `BLD-${b.id}`,
      name: b.name,
      kind: b.kind,
      polygon: rectPolygon(centre, localAxis, b.alongLengthM, localN, b.depthM),
      labelAt: centre,
      dataQuality: 'illustrative',
    });
  });

  (seed.cargoAprons ?? []).forEach((c, i) => {
    const centre = toXY(c.alongM, c.lateralM);
    pavements.push({
      id: `PAV-CARGO-${i}`,
      polygon: rectPolygon(centre, axis, c.alongLengthM, axisN, c.depthM),
      kind: 'cargo',
    });
  });

  // Aerodrome control tower on the terminal island, if not supplied by the seed.
  if (!buildings.some((b) => b.kind === 'tower')) {
    const towerCentre = v.add(terminalCentroid, v.scale(axisN, -170));
    buildings.push({
      id: 'BLD-TOWER',
      name: 'Aerodrome Control Tower',
      kind: 'tower',
      polygon: rectPolygon(towerCentre, axis, 34, axisN, 34),
      labelAt: towerCentre,
      dataQuality: 'illustrative',
    });
  }

  /* ---------------------------------------------------------------- */
  /* 6. Bounds                                                         */
  /* ---------------------------------------------------------------- */
  const allPoints: Vec2[] = [
    ...nodes.map((n) => ({ x: n.x, y: n.y })),
    ...runways.flatMap((r) => [r.start, r.end]),
    ...buildings.flatMap((b) => b.polygon),
  ];
  const minX = Math.min(...allPoints.map((p) => p.x)) - 500;
  const maxX = Math.max(...allPoints.map((p) => p.x)) + 500;
  const minY = Math.min(...allPoints.map((p) => p.y)) - 500;
  const maxY = Math.max(...allPoints.map((p) => p.y)) + 500;

  const terminals: TerminalInfo[] = seed.terminals.map((t) => ({
    id: t.id,
    name: t.name,
    stands: stands.filter((s) => s.terminalId === t.id).length,
  }));

  return {
    id: seed.id,
    icao: seed.icao,
    iata: seed.iata,
    name: seed.name,
    city: seed.city,
    country: seed.country,
    elevationFt: seed.elevationFt,
    lat: seed.lat,
    lon: seed.lon,
    magVarDeg: seed.magVarDeg,
    runways,
    taxiNodes: nodes,
    taxiEdges: edges,
    stands,
    buildings,
    terminals,
    bounds: { minX, minY, maxX, maxY },
    dataNote: seed.note,
    pavements,
  };
}

export function runwayThreshold(runway: Runway, designator: string): { position: Vec2; headingDeg: number } {
  if (designator === runway.designator) {
    return { position: runway.start, headingDeg: runway.headingDeg };
  }
  return { position: runway.end, headingDeg: (runway.headingDeg + 180) % 360 };
}

export function getHoldingPointId(runway: Runway, designator: string): string {
  return `HOLD-${runway.designator}-${designator}`;
}
