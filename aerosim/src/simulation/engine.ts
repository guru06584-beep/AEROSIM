import type {
  AircraftType,
  Airport,
  FlightPhase,
  RunwayStatus,
  ScenarioRun,
  SimAircraft,
  SimEvent,
  Stand,
  TaxiEdge,
  TaxiNode,
  TrafficConflict,
  Vec2,
  WeatherState,
} from '../types';
import { AIRPORT_BY_ID, getAirport } from '../data/airports';
import { getAircraftType } from '../data/aircraft';
import { runwayThreshold } from '../data/buildAirport';
import {
  buildGraph,
  computeRoute,
  nearestNode,
  sampleRoute,
  type Graph,
  type PathOptions,
} from '../algorithms/pathfinding';
import { angleDelta, clamp, headingFromVec, normalizeHeading, v } from '../algorithms/geometry';
import { DEFAULT_WEATHER } from './weather';
import { createSystems, stepSystems, addFailure } from './systems';
import { stepFlight } from './physics';
import { FIXED_DT } from './clock';

/* ------------------------------------------------------------------ */
/* World                                                              */
/* ------------------------------------------------------------------ */

export interface WorldStats {
  flightsSpawned: number;
  flightsCompleted: number;
  takeoffs: number;
  landings: number;
  totalTaxiTimeSec: number;
  taxiSamples: number;
  runwayBusySec: number;
  conflictsDetected: number;
  emergenciesCompleted: number;
  distanceTaxiedM: number;
}

export interface EmergencyVehicle {
  id: string;
  label: string;
  x: number;
  y: number;
  headingDeg: number;
  speedMs: number;
  route: { points: Vec2[]; cumulative: number[]; totalLengthM: number } | null;
  distanceAlongRouteM: number;
  active: boolean;
}

export interface World {
  clock: { time: number; tick: number; speed: number; paused: boolean; dt: number };
  airportId: string;
  weather: WeatherState;
  aircraft: SimAircraft[];
  events: SimEvent[];
  runwayStatus: RunwayStatus[];
  conflicts: TrafficConflict[];
  closedEdges: string[];
  closedRunways: string[];
  vehicles: EmergencyVehicle[];
  scenario: ScenarioRun | null;
  stats: WorldStats;
  eventSeq: number;
  aircraftSeq: number;
  replay: { t: number; frames: { id: string; x: number; y: number; headingDeg: number; phase: FlightPhase }[] }[];
  /**
   * Scenario events armed when the scenario loads. `after-takeoff` triggers
   * wait until the aircraft is airborne; `on-approach` triggers fire after a
   * delay and keep the approach phase so glideslope tracking survives.
   */
  pendingTriggers: {
    aircraftId: string;
    kind: string;
    atSec: number;
    timing: 'after-takeoff' | 'on-approach';
  }[];
}

const graphCache = new Map<string, Graph>();
const edgeCache = new Map<string, Map<string, TaxiEdge>>();
const nodeCache = new Map<string, Map<string, TaxiNode>>();

export function getGraph(airport: Airport): Graph {
  let g = graphCache.get(airport.id);
  if (!g) {
    g = buildGraph(airport);
    graphCache.set(airport.id, g);
  }
  return g;
}

function getEdgeMap(airport: Airport): Map<string, TaxiEdge> {
  let m = edgeCache.get(airport.id);
  if (!m) {
    m = new Map(airport.taxiEdges.map((e) => [e.id, e]));
    edgeCache.set(airport.id, m);
  }
  return m;
}

function getNodeMap(airport: Airport): Map<string, TaxiNode> {
  let m = nodeCache.get(airport.id);
  if (!m) {
    m = new Map(airport.taxiNodes.map((n) => [n.id, n]));
    nodeCache.set(airport.id, m);
  }
  return m;
}

export function emptyStats(): WorldStats {
  return {
    flightsSpawned: 0,
    flightsCompleted: 0,
    takeoffs: 0,
    landings: 0,
    totalTaxiTimeSec: 0,
    taxiSamples: 0,
    runwayBusySec: 0,
    conflictsDetected: 0,
    emergenciesCompleted: 0,
    distanceTaxiedM: 0,
  };
}

export function initialRunwayStatus(airport: Airport): RunwayStatus[] {
  return airport.runways.map((r) => ({
    runwayId: r.id,
    closed: false,
    reason: null,
    occupiedBy: null,
    clearedFor: null,
    utilizationSec: 0,
    movements: 0,
  }));
}

export function createWorld(airportId: string, weather: WeatherState = DEFAULT_WEATHER): World {
  const airport = getAirport(airportId);
  return {
    clock: { time: 0, tick: 0, speed: 1, paused: true, dt: FIXED_DT },
    airportId: airport.id,
    weather: { ...weather },
    aircraft: [],
    events: [],
    runwayStatus: initialRunwayStatus(airport),
    conflicts: [],
    closedEdges: [],
    closedRunways: [],
    vehicles: [],
    scenario: null,
    stats: emptyStats(),
    eventSeq: 0,
    aircraftSeq: 0,
    replay: [],
    pendingTriggers: [],
  };
}

/* ------------------------------------------------------------------ */
/* Events                                                             */
/* ------------------------------------------------------------------ */

export function makeEvent(
  world: World,
  severity: SimEvent['severity'],
  category: SimEvent['category'],
  message: string,
  aircraft?: SimAircraft,
): SimEvent {
  world.eventSeq += 1;
  return {
    id: `EVT-${world.eventSeq}`,
    t: world.clock.time,
    severity,
    category,
    aircraftId: aircraft?.id,
    callsign: aircraft?.callsign,
    message,
  };
}

function log(
  world: World,
  severity: SimEvent['severity'],
  category: SimEvent['category'],
  message: string,
  aircraft?: SimAircraft,
): void {
  world.events.push(makeEvent(world, severity, category, message, aircraft));
  if (world.events.length > 400) world.events.splice(0, world.events.length - 400);
}

/* ------------------------------------------------------------------ */
/* Aircraft creation                                                  */
/* ------------------------------------------------------------------ */

const OPERATORS = ['SIA', 'BAW', 'JAL', 'UAE', 'QFA', 'KLM', 'CPA', 'DLH', 'ANA', 'THY'];

export interface SpawnOptions {
  typeId: string;
  standId?: string;
  callsign?: string;
  origin?: string;
  destination?: string;
}

export function spawnAircraft(world: World, opts: SpawnOptions): { world: World; aircraft: SimAircraft } {
  const airport = getAirport(world.airportId);
  const type = getAircraftType(opts.typeId);
  const stand =
    airport.stands.find((s) => s.id === opts.standId) ??
    pickCompatibleStand(airport, type);
  const systems = createSystems(type);
  systems.batteryOn = true;
  systems.engineRunning = systems.engineRunning.map(() => true);
  systems.engineN1 = systems.engineN1.map(() => 20);
  systems.engineN2 = systems.engineN2.map(() => 60);
  systems.hydraulicPressurePsi = [3000, 3000, 2700];
  systems.parkBrake = true;

  world.aircraftSeq += 1;
  const index = world.aircraftSeq;
  const operator = OPERATORS[index % OPERATORS.length];

  const aircraft: SimAircraft = {
    id: `AC-${index}`,
    callsign: opts.callsign ?? `${operator}${100 + index * 7}`,
    typeId: type.id,
    airportId: airport.id,
    operator,
    motion: 'ground',
    phase: 'parked',
    x: stand?.x ?? 0,
    y: stand?.y ?? 0,
    headingDeg: stand?.headingDeg ?? 0,
    groundSpeedMs: 0,
    targetSpeedMs: 0,
    iasKt: 0,
    altitudeFt: 0,
    verticalSpeedFpm: 0,
    pitchDeg: 0,
    rollDeg: 0,
    gateId: stand?.id ?? null,
    standId: stand?.id ?? null,
    runwayId: null,
    assignedRunwayEnd: null,
    route: null,
    routeIndex: 0,
    distanceAlongRouteM: 0,
    targetNodeId: null,
    targetLabel: null,
    currentEdgeId: null,
    nextEdgeId: null,
    holdingReason: null,
    holdsAtNodeId: null,
    runwayClearance: false,
    systems,
    controls: {
      pitchInput: 0,
      rollInput: 0,
      yawInput: 0,
      throttle: 0,
      flaps: 0,
      speedbrake: 0,
      gearDown: true,
    },
    ap: { altitudeFt: 30000, headingDeg: stand?.headingDeg ?? 0, speedKt: 250 },
    scheduledDeparture: null,
    scheduledArrival: null,
    origin: opts.origin ?? airport.iata,
    destination: opts.destination ?? 'SIN',
    blockTimeSec: 0,
    taxiStartTime: null,
    taxiTimeSec: 0,
    delaySec: 0,
    createdAt: world.clock.time,
    landedAt: null,
    conflictCount: 0,
  };

  world.aircraft = [...world.aircraft, aircraft];
  world.stats.flightsSpawned += 1;
  log(world, 'info', 'ground', `${aircraft.callsign} (${type.model}) placed at stand ${aircraft.standId}`, aircraft);
  return { world, aircraft };
}

export function pickCompatibleStand(airport: Airport, type: AircraftType): Stand | undefined {
  return (
    airport.stands.find((s) => s.maxWingspanM >= type.wingspanM && !s.remote) ??
    airport.stands.find((s) => s.maxWingspanM >= type.wingspanM) ??
    airport.stands[0]
  );
}

/* ------------------------------------------------------------------ */
/* Route assignment                                                   */
/* ------------------------------------------------------------------ */

function pathOptions(world: World): PathOptions {
  return {
    closedEdgeIds: world.closedEdges,
    closedRunwayIds: world.closedRunways,
  };
}

export function assignRoute(
  world: World,
  aircraftId: string,
  targetNodeId: string,
  label: string | null,
  reason: string,
): World {
  const airport = getAirport(world.airportId);
  const graph = getGraph(airport);
  const aircraft = world.aircraft.find((a) => a.id === aircraftId);
  if (!aircraft) return world;

  const routeNode = aircraft.route
    ? aircraft.route.nodeIds[Math.min(aircraft.routeIndex + 1, aircraft.route.nodeIds.length - 1)]
    : null;
  const fallbackStart = nearestNode(
    airport,
    (n) => n.kind === 'stand' || n.kind === 'apron' || n.kind === 'intersection',
    { x: aircraft.x, y: aircraft.y },
  );
  const from = routeNode ?? fallbackStart?.id ?? (aircraft.standId ? `STD-${aircraft.standId}` : null);
  if (!from) return world;

  const route = computeRoute(airport, graph, from, targetNodeId, pathOptions(world), reason);
  if (!route) {
    log(world, 'warning', 'ground', `No available taxi route to ${label ?? targetNodeId}`, aircraft);
    return world;
  }
  route.computedAt = world.clock.time;

  const updated: SimAircraft = {
    ...aircraft,
    route,
    routeIndex: 0,
    distanceAlongRouteM: 0,
    targetNodeId,
    targetLabel: label,
    phase: aircraft.phase === 'parked' || aircraft.phase === 'arrived' ? 'taxi-out' : aircraft.phase,
    motion: 'ground',
    holdingReason: null,
    holdsAtNodeId: null,
  };
  updated.taxiStartTime = updated.taxiStartTime ?? world.clock.time;
  updated.currentEdgeId = route.edgeIds[0] ?? null;

  world.aircraft = world.aircraft.map((a) => (a.id === aircraftId ? updated : a));
  log(
    world,
    'info',
    'ground',
    `${aircraft.callsign}: taxi route to ${label ?? targetNodeId} via ${route.edgeIds.length} segments, ${(
      route.totalLengthM / 1000
    ).toFixed(2)} km`,
    aircraft,
  );
  return world;
}

export function assignRouteToRunway(
  world: World,
  aircraftId: string,
  runwayId: string,
  designator: string,
): World {
  const airport = getAirport(world.airportId);
  const runway = airport.runways.find((r) => r.id === runwayId);
  if (!runway) return world;
  const holdId = `HOLD-${runway.designator}-${designator}`;
  const hold = airport.taxiNodes.find((n) => n.id === holdId) ?? airport.taxiNodes.find((n) => n.id === `HOLD-${runway.designator}-${runway.designator}`);
  if (!hold) return world;
  const aircraft = world.aircraft.find((a) => a.id === aircraftId);
  let w = assignRoute(world, aircraftId, hold.id, `RWY ${designator}`, 'Departure taxi');
  w.aircraft = w.aircraft.map((a) =>
    a.id === aircraftId
      ? { ...a, runwayId: runway.id, assignedRunwayEnd: designator, phase: 'taxi-out' }
      : a,
  );
  if (aircraft) {
    log(w, 'info', 'runway', `${aircraft.callsign} assigned departure runway ${designator}`, aircraft);
  }
  return w;
}

export function assignRouteToStand(world: World, aircraftId: string, standId: string): World {
  const airport = getAirport(world.airportId);
  const stand = airport.stands.find((s) => s.id === standId);
  if (!stand) return world;
  const worldAfter = assignRoute(world, aircraftId, stand.nodeId, `Stand ${stand.id}`, 'Arrival taxi');
  worldAfter.aircraft = worldAfter.aircraft.map((a) =>
    a.id === aircraftId ? { ...a, gateId: stand.id, standId: stand.id, phase: 'taxi-in' } : a,
  );
  return worldAfter;
}

/* ------------------------------------------------------------------ */
/* Clearances                                                         */
/* ------------------------------------------------------------------ */

function statusFor(world: World, runwayId: string): RunwayStatus | undefined {
  return world.runwayStatus.find((s) => s.runwayId === runwayId);
}

export function lineUpAircraft(world: World, aircraftId: string): { world: World; ok: boolean; message: string } {
  const aircraft = world.aircraft.find((a) => a.id === aircraftId);
  if (!aircraft) return { world, ok: false, message: 'Aircraft not found' };
  if (!aircraft.runwayId || !aircraft.assignedRunwayEnd) {
    return { world, ok: false, message: 'No departure runway assigned' };
  }
  const airport = getAirport(world.airportId);
  const runway = airport.runways.find((r) => r.id === aircraft.runwayId);
  if (!runway) return { world, ok: false, message: 'Runway not found' };
  const status = statusFor(world, runway.id);
  if (!status) return { world, ok: false, message: 'Runway status unavailable' };
  if (status.closed) return { world, ok: false, message: `Runway ${runway.designator} is closed` };
  if (status.occupiedBy && status.occupiedBy !== aircraft.id) {
    return { world, ok: false, message: 'Runway is occupied' };
  }

  const threshold = runwayThreshold(runway, aircraft.assignedRunwayEnd);
  const lineupPoint = v.add(
    v.add(threshold.position, { x: 0, y: 0 }),
    v.scale(
      { x: Math.sin((threshold.headingDeg * Math.PI) / 180), y: Math.cos((threshold.headingDeg * Math.PI) / 180) },
      70,
    ),
  );

  world.aircraft = world.aircraft.map((a) =>
    a.id === aircraftId
      ? {
          ...a,
          phase: 'lineup',
          motion: 'ground',
          x: lineupPoint.x,
          y: lineupPoint.y,
          headingDeg: threshold.headingDeg,
          groundSpeedMs: 0,
          iasKt: 0,
          altitudeFt: 0,
          pitchDeg: 0,
          rollDeg: 0,
          route: null,
          routeIndex: 0,
          distanceAlongRouteM: 0,
          runwayClearance: true,
          systems: { ...a.systems, parkBrake: false, flaps: Math.max(a.systems.flaps, 1) },
          controls: {
            ...a.controls,
            throttle: 0,
            pitchInput: 0,
            rollInput: 0,
            flaps: Math.max(a.controls.flaps, 1),
          },
        }
      : a,
  );
  status.clearedFor = aircraftId;
  status.occupiedBy = aircraftId;
  log(world, 'caution', 'runway', `${aircraft.callsign} lined up runway ${aircraft.assignedRunwayEnd}, cleared for takeoff`, aircraft);
  return { world, ok: true, message: `Lined up and cleared for takeoff, runway ${aircraft.assignedRunwayEnd}` };
}

export function clearTakeoff(world: World, aircraftId: string): World {
  const aircraft = world.aircraft.find((a) => a.id === aircraftId);
  if (!aircraft?.runwayId) return world;
  const status = statusFor(world, aircraft.runwayId);
  if (status && !status.closed) {
    status.clearedFor = aircraftId;
    log(world, 'info', 'runway', `${aircraft.callsign} cleared for takeoff ${aircraft.assignedRunwayEnd}`, aircraft);
  }
  return world;
}

/** Position the aircraft on a 3° approach, 8 NM final. */
export function setupApproach(
  world: World,
  aircraftId: string,
  runwayId: string,
  designator: string,
): World {
  const airport = getAirport(world.airportId);
  const runway = airport.runways.find((r) => r.id === runwayId);
  const aircraft = world.aircraft.find((a) => a.id === aircraftId);
  if (!runway || !aircraft) return world;
  const threshold = runwayThreshold(runway, designator);
  const inboundHeading = threshold.headingDeg;
  const back = { x: -Math.sin((inboundHeading * Math.PI) / 180), y: -Math.cos((inboundHeading * Math.PI) / 180) };
  const distanceM = 8 * 1852;
  const position = v.add(threshold.position, v.scale(back, distanceM));
  const glideAltFt = Math.round((distanceM * Math.tan((3 * Math.PI) / 180)) / 0.3048);
  const type = getAircraftType(aircraft.typeId);

  const status = statusFor(world, runway.id);
  if (status && !status.closed) {
    status.occupiedBy = aircraftId;
    status.clearedFor = aircraftId;
  }

  world.aircraft = world.aircraft.map((a) =>
    a.id === aircraftId
      ? {
          ...a,
          phase: 'approach',
          motion: 'air',
          x: position.x,
          y: position.y,
          headingDeg: inboundHeading,
          altitudeFt: glideAltFt,
          verticalSpeedFpm: -700,
          iasKt: type.vappKt,
          groundSpeedMs: type.vappKt * 0.514444,
          pitchDeg: 2,
          rollDeg: 0,
          runwayId: runway.id,
          assignedRunwayEnd: designator,
          route: null,
          runwayClearance: true,
          controls: {
            ...a.controls,
            throttle: 0.32,
            flaps: 3,
            gearDown: true,
            pitchInput: 0,
            rollInput: 0,
          },
          systems: { ...a.systems, gearDown: true, gearPosition: 1, flaps: 3 },
        }
      : a,
  );
  log(world, 'info', 'flight', `${aircraft.callsign} established on 8 NM final runway ${designator}`, aircraft);
  return world;
}

/* ------------------------------------------------------------------ */
/* Infrastructure state                                               */
/* ------------------------------------------------------------------ */

export function toggleEdgeClosure(world: World, edgeId: string): World {
  const airport = getAirport(world.airportId);
  const edge = getEdgeMap(airport).get(edgeId);
  const closing = !world.closedEdges.includes(edgeId);
  world.closedEdges = closing
    ? [...world.closedEdges, edgeId]
    : world.closedEdges.filter((id) => id !== edgeId);
  if (edge) {
    log(
      world,
      closing ? 'caution' : 'info',
      'ground',
      closing ? `Taxiway ${edge.name} closed for maintenance` : `Taxiway ${edge.name} reopened`,
    );
  }
  if (closing) rerouteAffectedAircraft(world);
  return world;
}

export function toggleRunwayClosure(world: World, runwayId: string): World {
  const airport = getAirport(world.airportId);
  const runway = airport.runways.find((r) => r.id === runwayId);
  const status = statusFor(world, runwayId);
  if (!status) return world;
  status.closed = !status.closed;
  status.reason = status.closed ? 'Runway works / inspection' : null;
  world.closedRunways = status.closed
    ? Array.from(new Set([...world.closedRunways, runwayId]))
    : world.closedRunways.filter((id) => id !== runwayId);
  log(
    world,
    status.closed ? 'warning' : 'info',
    'runway',
    `${runway?.designator}/${runway?.reciprocal} ${status.closed ? 'closed for works' : 'reopened'}`,
  );
  if (status.closed) rerouteAffectedAircraft(world);
  return world;
}

export function rerouteAffectedAircraft(world: World): void {
  const airport = getAirport(world.airportId);
  const graph = getGraph(airport);
  for (const aircraft of [...world.aircraft]) {
    if (aircraft.motion !== 'ground' || !aircraft.route || !aircraft.targetNodeId) continue;
    if (['lineup', 'takeoff-roll', 'parked', 'arrived'].includes(aircraft.phase)) continue;
    const nodeIds = aircraft.route.nodeIds;
    const aheadIndex = Math.min(aircraft.routeIndex + 1, nodeIds.length - 1);
    const startNode = nodeIds[aheadIndex];
    const route = computeRoute(
      airport,
      graph,
      startNode,
      aircraft.targetNodeId,
      pathOptions(world),
      'Reroute after closure',
    );
    if (!route) {
      log(world, 'warning', 'ground', `${aircraft.callsign}: no route available after closure`, aircraft);
      world.aircraft = world.aircraft.map((a) =>
        a.id === aircraft.id ? { ...a, holdingReason: 'No available route', groundSpeedMs: 0 } : a,
      );
      continue;
    }
    const startPoint = graph.nodeById.get(startNode) as TaxiNode;
    const offset = v.dist(startPoint, { x: aircraft.x, y: aircraft.y });
    route.computedAt = world.clock.time;
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraft.id
        ? { ...a, route, routeIndex: 0, distanceAlongRouteM: 0, holdingReason: null }
        : a,
    );
    void offset;
    log(
      world,
      'info',
      'ground',
      `${aircraft.callsign} rerouted — ${(route.totalLengthM / 1000).toFixed(2)} km via ${new Set(route.edgeIds.map((id) => getEdgeMap(airport).get(id)?.name)).size} taxiways`,
      aircraft,
    );
  }
}

export function logScenarioEvent(world: World, message: string): void {
  log(world, 'info', 'scenario', message);
  if (world.scenario) {
    world.scenario.actions = [...world.scenario.actions, { t: world.clock.time, action: message }];
  }
}

export function spawnEmergencyVehicle(world: World, targetNodeId: string): World {
  const airport = getAirport(world.airportId);
  const graph = getGraph(airport);
  const startCandidates = airport.taxiNodes.filter((n) => n.kind === 'intersection');
  const start = startCandidates[0];
  if (!start) return world;
  const target = graph.nodeById.get(targetNodeId) ?? start;
  const path = computeRoute(airport, graph, start.id, target.id, pathOptions(world), 'Emergency response');
  if (!path) return world;
  const id = `EV-${world.vehicles.length + 1}`;
  world.vehicles = [
    ...world.vehicles,
    {
      id,
      label: `Emergency ${world.vehicles.length + 1}`,
      x: start.x,
      y: start.y,
      headingDeg: 0,
      speedMs: 12,
      route: { points: path.points, cumulative: path.cumulative, totalLengthM: path.totalLengthM },
      distanceAlongRouteM: 0,
      active: true,
    },
  ];
  log(world, 'warning', 'ground', `${id} dispatched to ${target.label ?? target.id}`, undefined);
  return world;
}

/* ------------------------------------------------------------------ */
/* Ground movement                                                    */
/* ------------------------------------------------------------------ */

interface GroundContext {
  airport: Airport;
  graph: Graph;
  edgeById: Map<string, TaxiEdge>;
  nodeById: Map<string, TaxiNode>;
  occupancy: Map<string, string>;
  time: number;
}

function runwayFreeForCrossing(world: World, runwayIds: string[], aircraftId: string): boolean {
  for (const id of runwayIds) {
    const status = statusFor(world, id);
    if (!status) continue;
    if (status.closed) return false;
    if (status.occupiedBy && status.occupiedBy !== aircraftId) return false;
  }
  return true;
}

function stepGroundAircraft(
  world: World,
  aircraft: SimAircraft,
  ctx: GroundContext,
  dt: number,
): SimAircraft {
  let a = aircraft;
  const route = a.route;
  if (!route || route.edgeIds.length === 0) return a;

  let idx = a.routeIndex;
  if (idx >= route.edgeIds.length) return a;
  const edge = ctx.edgeById.get(route.edgeIds[idx]);
  const nextNode = ctx.nodeById.get(route.nodeIds[idx + 1]);
  if (!edge || !nextNode) return a;

  const remaining = route.cumulative[idx + 1] - a.distanceAlongRouteM;
  const isFinal = idx + 1 === route.nodeIds.length - 1;
  const nextEdge =
    idx + 1 < route.edgeIds.length ? ctx.edgeById.get(route.edgeIds[idx + 1]) : undefined;
  const occupiedByOther = nextEdge ? ctx.occupancy.get(nextEdge.id) : undefined;
  const blockedByAircraft = Boolean(occupiedByOther && occupiedByOther !== a.id);
  const closedAhead = Boolean(
    nextEdge && world.closedEdges.includes(nextEdge.id),
  );
  const runwayCrossingEdgeBlocks = Boolean(
    nextEdge &&
      nextEdge.crossesRunways.length > 0 &&
      !runwayFreeForCrossing(world, nextEdge.crossesRunways, a.id),
  );

  const mustStop = isFinal || blockedByAircraft || closedAhead || runwayCrossingEdgeBlocks;

  let vmax = 7.7;
  if (edge.kind === 'apron' || nextEdge?.kind === 'apron') vmax = 5.1;
  if (edge.crossesRunways.length > 0) vmax = 6.2;
  if (remaining < 70) vmax = Math.min(vmax, 4.6);
  if (mustStop) {
    // Brake to the stop point but keep a slow creep so the aircraft can close
    // the last few metres onto the holding point or stand lead-in.
    const brakingLimit = Math.sqrt(2 * 1.0 * Math.max(0, remaining - 0.4));
    vmax = Math.min(vmax, Math.max(0.45, brakingLimit));
  }

  let speed = a.groundSpeedMs;
  if (speed < vmax) speed = Math.min(vmax, speed + 0.85 * dt);
  else speed = Math.max(vmax, speed - 1.1 * dt);
  if (speed < 0.05 && vmax < 0.05) speed = 0;

  let distance = a.distanceAlongRouteM + speed * dt;
  let routeIndex = idx;
  let arrived = false;

  if (distance >= route.cumulative[idx + 1]) {
    if (isFinal) {
      distance = route.cumulative[idx + 1];
      arrived = true;
      speed = 0;
    } else {
      routeIndex = idx + 1;
      if (routeIndex >= route.edgeIds.length) {
        arrived = true;
        speed = 0;
      }
    }
  }

  const sample = sampleRoute(route, distance);
  const targetHeading = sample.headingDeg;
  const headingDelta = angleDelta(targetHeading, a.headingDeg);
  const maxTurn = 22 * dt;
  const heading = arrived
    ? nextNode.kind === 'holding'
      ? nextNode.runwayId
        ? runwayHeadingFor(world, nextNode.runwayId)
        : a.headingDeg
      : a.headingDeg
    : normalizeHeading(a.headingDeg + clamp(headingDelta, -maxTurn, maxTurn));

  a = {
    ...a,
    x: sample.point.x,
    y: sample.point.y,
    headingDeg: heading,
    groundSpeedMs: speed,
    routeIndex,
    distanceAlongRouteM: distance,
    currentEdgeId: routeIndex < route.edgeIds.length ? route.edgeIds[routeIndex] : null,
    nextEdgeId: routeIndex + 1 < route.edgeIds.length ? route.edgeIds[routeIndex + 1] : null,
    iasKt: speed / 0.514444,
    holdingReason:
      mustStop && !isFinal
        ? runwayCrossingEdgeBlocks
          ? `Runway ${nextEdge?.crossesRunways.map((r) => r.replace('RWY-', '')).join(', ')} in use`
          : blockedByAircraft
            ? 'Traffic ahead'
            : closedAhead
              ? 'Taxiway closed'
              : 'Holding'
        : null,
  };

  if (arrived) {
    if (nextNode.kind === 'holding') {
      a = {
        ...a,
        phase: 'holding',
        motion: 'ground',
        groundSpeedMs: 0,
        holdingReason: `Holding short RWY ${nextNode.label ?? ''}`.trim(),
        holdsAtNodeId: nextNode.id,
      };
      if (aircraft.phase !== 'holding') {
        log(
          world,
          'info',
          'runway',
          `${a.callsign} holding short runway ${nextNode.label ?? ''}`,
          a,
        );
      }
    } else if (nextNode.kind === 'stand') {
      a = {
        ...a,
        phase: 'arrived',
        motion: 'ground',
        groundSpeedMs: 0,
        holdingReason: null,
        systems: { ...a.systems, parkBrake: true },
      };
      log(world, 'info', 'ground', `${a.callsign} parked at stand ${nextNode.label ?? ''}`, a);
    } else {
      a = { ...a, phase: a.phase === 'taxi-in' ? 'arrived' : a.phase, groundSpeedMs: 0 };
    }
  } else {
    a = { ...a, holdingReason: a.holdingReason };
  }

  // Runway occupancy by a crossing aircraft is implicit: the runway status is
  // handled by departure/arrival phases, not by taxi crossings.
  return a;
}

function runwayHeadingFor(world: World, runwayId: string): number {
  const airport = getAirport(world.airportId);
  const runway = airport.runways.find((r) => r.id === runwayId);
  return runway?.headingDeg ?? 0;
}

/* ------------------------------------------------------------------ */
/* Conflict detection                                                 */
/* ------------------------------------------------------------------ */

export function detectConflicts(world: World): TrafficConflict[] {
  const ground = world.aircraft.filter((a) => a.motion === 'ground');
  const found: TrafficConflict[] = [];
  for (let i = 0; i < ground.length; i++) {
    for (let j = i + 1; j < ground.length; j++) {
      const a = ground[i];
      const b = ground[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 55) {
        found.push({
          id: `CF-${a.id}-${b.id}`,
          aircraftA: a.id,
          aircraftB: b.id,
          nodeId: 'proximity',
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          distanceM: d,
          detectedAt: world.clock.time,
          severity: d < 30 ? 'severe' : 'advisory',
          resolved: false,
        });
      }
    }
  }
  return found;
}

/* ------------------------------------------------------------------ */
/* World step                                                         */
/* ------------------------------------------------------------------ */

const TAXI_PHASES: FlightPhase[] = ['taxi-out', 'taxi-in', 'holding', 'pushback'];
const FLIGHT_PHASES: FlightPhase[] = [
  'lineup',
  'takeoff-roll',
  'rotation',
  'climb',
  'cruise',
  'descent',
  'approach',
  'rollout',
  'emergency',
];

export function stepWorld(input: World, dt: number): World {
  if (input.clock.paused) return input;
  const world: World = {
    ...input,
    clock: { ...input.clock, time: input.clock.time + dt, tick: input.clock.tick + 1 },
    aircraft: input.aircraft.map((a) => ({
      ...a,
      systems: a.systems,
      controls: { ...a.controls },
    })),
    runwayStatus: input.runwayStatus.map((s) => ({ ...s })),
    events: [...input.events],
    stats: { ...input.stats },
    conflicts: [],
  };
  // Scheduled scenario events (armed at scenario load, not on a wall clock).
  if (world.pendingTriggers.length > 0) {
    const remaining: World['pendingTriggers'] = [];
    for (const trigger of world.pendingTriggers) {
      const target = world.aircraft.find((a) => a.id === trigger.aircraftId);
      // A removed aircraft drops its trigger.
      const due =
        !target ||
        (world.clock.time >= trigger.atSec &&
          (trigger.timing !== 'after-takeoff' || (target.motion === 'air' && target.altitudeFt > 40)));
      if (!due) {
        remaining.push(trigger);
        continue;
      }
      if (target) {
        triggerEmergency(world, trigger.aircraftId, trigger.kind, {
          preservePhase: trigger.timing === 'on-approach',
          cause: 'Scenario event',
        });
      }
    }
    world.pendingTriggers = remaining;
  }

  const airport = getAirport(world.airportId);
  const graph = getGraph(airport);
  const edgeById = getEdgeMap(airport);
  const nodeById = getNodeMap(airport);

  // Occupancy from the state at the start of the step.
  const occupancy = new Map<string, string>();
  for (const a of world.aircraft) {
    if (a.motion !== 'ground' || !a.route) continue;
    const edgeId = a.route.edgeIds[a.routeIndex];
    if (!edgeId) continue;
    const edge = edgeById.get(edgeId);
    if (edge && edge.lengthM < 45) continue;
    occupancy.set(edgeId, a.id);
  }

  const sorted = [...world.aircraft].sort((a, b) => {
    const pa = a.scheduledDeparture ?? a.createdAt;
    const pb = b.scheduledDeparture ?? b.createdAt;
    return pa - pb || a.id.localeCompare(b.id);
  });

  for (const aircraft of sorted) {
    const type = getAircraftType(aircraft.typeId);
    let current = world.aircraft.find((a) => a.id === aircraft.id) as SimAircraft;

    // Ground taxi movement.
    if (
      current.motion === 'ground' &&
      current.route &&
      TAXI_PHASES.includes(current.phase) &&
      current.phase !== 'pushback'
    ) {
      current = stepGroundAircraft(world, current, { airport, graph, edgeById, nodeById, occupancy, time: world.clock.time }, dt);
      if (current.currentEdgeId) occupancy.set(current.currentEdgeId, current.id);
    }

    // Systems always tick.
    const systemResult = stepSystems(current.systems, {
      dt,
      type,
      throttle: current.controls.throttle,
      engineStartRequested: false,
      onGround: current.motion === 'ground',
      altitudeFt: current.altitudeFt,
    });
    current = { ...current, systems: systemResult.systems };

    // Flight physics.
    if (FLIGHT_PHASES.includes(current.phase)) {
      // Autopilot / autothrust assistance.
      let throttleOverride: number | undefined;
      if (current.systems.autothrustOn && current.phase !== 'takeoff-roll' && current.phase !== 'rollout') {
        const error = current.ap.speedKt - current.iasKt;
        current = {
          ...current,
          controls: {
            ...current.controls,
            throttle: clamp(current.controls.throttle + clamp(error * 0.004, -0.02, 0.02) * dt, 0, 1),
          },
        };
      }
      if (current.phase === 'approach') {
        // Approach speed hold: the glideslope is flown by the model, thrust is
        // managed to hold Vapp so the final approach remains stable.
        const speedError = type.vappKt - current.iasKt;
        current = {
          ...current,
          controls: {
            ...current.controls,
            throttle: clamp(current.controls.throttle + speedError * 0.0025, 0.05, 1),
          },
        };
      }
      if (current.systems.autopilotOn && current.motion === 'air') {
        const altError = current.ap.altitudeFt - current.altitudeFt;
        const hdgError = angleDelta(current.ap.headingDeg, current.headingDeg);
        current = {
          ...current,
          controls: {
            ...current.controls,
            pitchInput: clamp(altError / 1500, -0.6, 0.6),
            rollInput: clamp(hdgError / 25, -0.7, 0.7),
          },
        };
      }
      if (current.phase === 'takeoff-roll' || current.phase === 'lineup') {
        if (current.controls.throttle > 0.6 && current.phase === 'lineup') {
          current = { ...current, phase: 'takeoff-roll' };
          log(world, 'caution', 'runway', `${current.callsign} takeoff roll runway ${current.assignedRunwayEnd}`, current);
        }
      }
      if (current.phase === 'rollout') {
        // Autobrake / reverse deceleration after touchdown.
        throttleOverride = 0;
        const decel = 2.6;
        const speed = Math.max(0, current.groundSpeedMs - decel * dt);
        current = {
          ...current,
          groundSpeedMs: speed,
          iasKt: speed / 0.514444,
          x: current.x + Math.sin((current.headingDeg * Math.PI) / 180) * speed * dt,
          y: current.y + Math.cos((current.headingDeg * Math.PI) / 180) * speed * dt,
          altitudeFt: 0,
          verticalSpeedFpm: 0,
          pitchDeg: Math.max(0, current.pitchDeg - 3 * dt),
        };
        if (speed <= 0.5) {
          current = {
            ...current,
            phase: 'taxi-in',
            groundSpeedMs: 0,
            iasKt: 0,
            motion: 'ground',
            controls: { ...current.controls, throttle: 0, pitchInput: 0, speedbrake: 0, flaps: 0 },
          };
          const status = statusFor(world, current.runwayId ?? '');
          if (status) {
            status.occupiedBy = null;
            status.clearedFor = null;
          }
          const stand = airport.stands.find((s) => s.maxWingspanM >= type.wingspanM && !s.remote);
          if (stand) {
            const exit = nearestNode(airport, (n) => n.kind === 'holding' || n.kind === 'intersection', { x: current.x, y: current.y });
            if (exit) {
              current = { ...current, x: exit.x, y: exit.y, standId: stand.id, gateId: stand.id };
            }
            log(world, 'info', 'flight', `${current.callsign} vacated the runway, taxiing to stand ${stand.id}`, current);
            const after = assignRouteToStand(world, current.id, stand.id);
            world.aircraft = after.aircraft;
            world.events = after.events;
            current = after.aircraft.find((a) => a.id === current.id) ?? current;
          }
        }
      } else {
        const result = stepFlight(current, type, current.systems, current.controls, world.weather, dt, throttleOverride);
        const before = current.phase;
        current = result.aircraft;
        if (current.phase === 'takeoff-roll' && result.liftOff) {
          current = { ...current, phase: 'climb', runwayClearance: false, altitudeFt: Math.max(10, current.altitudeFt) };
          world.stats.takeoffs += 1;
          const status = statusFor(world, current.runwayId ?? '');
          if (status) {
            status.occupiedBy = null;
            status.clearedFor = null;
            status.movements += 1;
          }
          log(world, 'info', 'runway', `${current.callsign} airborne runway ${current.assignedRunwayEnd}`, current);
        } else if (current.phase === 'climb' && current.verticalSpeedFpm < -300) {
          current = { ...current, phase: 'descent' };
        } else if ((current.phase === 'approach' || current.phase === 'descent') && result.touchdown) {
          current = {
            ...current,
            phase: 'rollout',
            motion: 'ground',
            altitudeFt: 0,
            verticalSpeedFpm: 0,
            controls: { ...current.controls, speedbrake: 1, throttle: 0, pitchInput: 0 },
          };
          world.stats.landings += 1;
          const status = statusFor(world, current.runwayId ?? '');
          if (status) {
            status.occupiedBy = current.id;
            status.movements += 1;
          }
          log(world, 'info', 'runway', `${current.callsign} touchdown runway ${current.assignedRunwayEnd}`, current);
        } else if (current.phase === 'climb' && current.altitudeFt > 20000 && Math.abs(current.verticalSpeedFpm) < 400) {
          current = { ...current, phase: 'cruise' };
        }
        if (before === 'approach' && current.phase === 'approach') {
          // Go-around if the runway is occupied by somebody else.
          const status = statusFor(world, current.runwayId ?? '');
          if (
            status &&
            status.occupiedBy &&
            status.occupiedBy !== current.id &&
            current.altitudeFt < 800
          ) {
            current = { ...current, phase: 'climb', controls: { ...current.controls, throttle: 1, pitchInput: 0.6 } };
            log(world, 'warning', 'flight', `${current.callsign} going around — runway occupied`, current);
          }
        }
      }
    }

    // Arrival taxi time accounting.
    if (current.phase === 'arrived' && aircraft.phase !== 'arrived') {
      const taxiTime = current.taxiStartTime ? world.clock.time - current.taxiStartTime : 0;
      current = { ...current, taxiTimeSec: taxiTime, landedAt: current.landedAt ?? world.clock.time };
      world.stats.totalTaxiTimeSec += taxiTime;
      world.stats.taxiSamples += 1;
      world.stats.flightsCompleted += 1;
      log(world, 'info', 'ground', `${current.callsign} completed — taxi time ${(taxiTime / 60).toFixed(1)} min`, current);
    }

    world.aircraft = world.aircraft.map((a) => (a.id === current.id ? current : a));
  }

  // Runway occupancy refresh.
  for (const status of world.runwayStatus) {
    const occupant = world.aircraft.find(
      (a) =>
        a.runwayId === status.runwayId &&
        ['lineup', 'takeoff-roll', 'rollout', 'landing', 'approach'].includes(a.phase) &&
        (a.phase !== 'approach' || a.altitudeFt < 1200),
    );
    if (occupant && !status.closed) {
      status.occupiedBy = occupant.id;
      status.utilizationSec += dt;
      world.stats.runwayBusySec += dt;
    } else if (!occupant) {
      status.occupiedBy = null;
    }
  }

  const conflicts = detectConflicts(world);
  if (conflicts.length > 0) {
    const newOnes = conflicts.filter(
      (c) => !input.conflicts.some((prev) => prev.aircraftA === c.aircraftA && prev.aircraftB === c.aircraftB),
    );
    for (const c of newOnes) {
      const a = world.aircraft.find((x) => x.id === c.aircraftA);
      const b = world.aircraft.find((x) => x.id === c.aircraftB);
      log(
        world,
        'warning',
        'ground',
        `Traffic conflict: ${a?.callsign ?? c.aircraftA} / ${b?.callsign ?? c.aircraftB} at ${c.distanceM.toFixed(0)} m`,
      );
      world.stats.conflictsDetected += 1;
    }
  }
  world.conflicts = conflicts;

  // Emergency vehicles.
  world.vehicles = world.vehicles.map((veh) => {
    if (!veh.active || !veh.route) return veh;
    const distance = Math.min(veh.route.totalLengthM, veh.distanceAlongRouteM + veh.speedMs * dt);
    let i = 1;
    while (i < veh.route.cumulative.length - 1 && veh.route.cumulative[i] < distance) i++;
    const p0 = veh.route.points[i - 1];
    const p1 = veh.route.points[i];
    const segLen = veh.route.cumulative[i] - veh.route.cumulative[i - 1] || 1;
    const t = (distance - veh.route.cumulative[i - 1]) / segLen;
    const p = v.lerp(p0, p1, clamp(t, 0, 1));
    const done = distance >= veh.route.totalLengthM;
    if (done) log(world, 'info', 'ground', `${veh.label} on scene`, undefined);
    return {
      ...veh,
      x: p.x,
      y: p.y,
      headingDeg: headingFromVec(v.sub(p1, p0)),
      distanceAlongRouteM: distance,
      active: !done,
    };
  });

  // Replay sampling every 2 s of simulated time.
  if (world.clock.tick % Math.round(2 / dt) === 0) {
    world.replay = [
      ...world.replay.slice(-1200),
      {
        t: world.clock.time,
        frames: world.aircraft.map((a) => ({
          id: a.id,
          x: a.x,
          y: a.y,
          headingDeg: a.headingDeg,
          phase: a.phase,
        })),
      },
    ];
  }

  return world;
}

/* ------------------------------------------------------------------ */
/* Scenario helper                                                    */
/* ------------------------------------------------------------------ */

export function triggerEmergency(
  world: World,
  aircraftId: string,
  kind: string,
  options: { preservePhase?: boolean; cause?: string } = {},
): World {
  const aircraft = world.aircraft.find((a) => a.id === aircraftId);
  if (!aircraft) return world;
  let systems = aircraft.systems;
  switch (kind) {
    case 'engine-failure':
      systems = addFailure(systems, 'engine-failure-1');
      break;
    case 'hydraulic-failure':
      systems = addFailure(systems, 'hydraulic-failure');
      break;
    case 'electrical-failure':
      systems = addFailure(systems, 'electrical-failure');
      break;
    case 'gear-malfunction':
      systems = { ...addFailure(systems, 'hydraulic-failure'), gearDown: false };
      break;
    case 'bird-strike':
      systems = addFailure(systems, 'engine-failure-2');
      break;
    case 'instrument-failure':
      systems = addFailure(systems, 'instrument-failure');
      break;
    case 'windshear':
      world.weather = {
        ...world.weather,
        windSpeedKt: Math.min(60, world.weather.windSpeedKt + 25),
        windDirectionDeg: (world.weather.windDirectionDeg + 60) % 360,
      };
      break;
    default:
      break;
  }
  world.aircraft = world.aircraft.map((a) =>
    a.id === aircraftId
      ? {
          ...a,
          systems,
          phase: options.preservePhase || a.motion !== 'air' ? a.phase : 'emergency',
          controls: kind === 'windshear' ? { ...a.controls, throttle: 1, pitchInput: 0.5 } : a.controls,
        }
      : a,
  );
  log(
    world,
    'critical',
    'system',
    `${aircraft.callsign}: ${kind.replace(/-/g, ' ')} declared${options.cause ? ` (${options.cause})` : ''}`,
    aircraft,
  );
  return world;
}

/* ------------------------------------------------------------------ */
/* Dashboard derived metrics                                          */
/* ------------------------------------------------------------------ */

export function deriveAirportStatus(world: World) {
  const airport = AIRPORT_BY_ID[world.airportId] ?? getAirport(world.airportId);
  const aircraft = world.aircraft;
  const taxiing = aircraft.filter((a) => a.motion === 'ground' && ['taxi-out', 'taxi-in'].includes(a.phase)).length;
  const onRunway = aircraft.filter((a) => ['lineup', 'takeoff-roll', 'rollout', 'landing', 'approach'].includes(a.phase)).length;
  const approach = aircraft.filter((a) => a.phase === 'approach' || a.phase === 'descent').length;
  const departing = aircraft.filter((a) => ['holding', 'lineup', 'takeoff-roll', 'parked'].includes(a.phase)).length;
  const airborne = aircraft.filter((a) => a.motion === 'air').length;
  const closedRunways = world.runwayStatus.filter((s) => s.closed).length;
  const blockedSegments = world.closedEdges.length;
  const operational = closedRunways < airport.runways.length;
  return {
    activeAircraft: aircraft.length,
    taxiing,
    onRunway,
    approach,
    departing,
    airborne,
    parked: aircraft.filter((a) => a.phase === 'parked' || a.phase === 'arrived').length,
    runwaysAvailable: airport.runways.length - closedRunways,
    runwayClosures: closedRunways,
    blockedSegments,
    conflicts: world.conflicts.length,
    operational,
    statusLabel: operational
      ? blockedSegments > 0
        ? 'OPERATIONAL — RESTRICTIONS'
        : 'OPERATIONAL'
      : 'CLOSED',
    weather: world.weather,
  };
}
