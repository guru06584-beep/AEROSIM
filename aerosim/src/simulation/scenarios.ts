import type { ScenarioDefinition, ScenarioObjective, ScenarioRun, SimAircraft, WeatherState } from '../types';
import { weatherFromPreset, WEATHER_PRESETS } from './weather';
import {
  assignRouteToRunway,
  assignRouteToStand,
  createWorld,
  lineUpAircraft,
  logScenarioEvent,
  setupApproach,
  spawnAircraft,
  type World,
} from './engine';

const W = (id: string): WeatherState => weatherFromPreset(id);

export interface ScenarioPlanItem {
  typeId: string;
  standId?: string;
  role: 'departure' | 'arrival' | 'parked';
  callsign?: string;
}

export interface ScenarioSpec extends ScenarioDefinition {
  plan: ScenarioPlanItem[];
}

export const SCENARIOS: ScenarioSpec[] = [
  {
    id: 'normal-ops',
    name: 'Normal airport operations',
    description:
      'A single A320neo departure from Terminal 3. Taxi to runway 02C, line up, take off and fly a normal profile.',
    airportId: 'WSSS',
    typeId: 'a320neo',
    category: 'Normal operations',
    weatherPreset: 'standard',
    weather: W('standard'),
    runwayId: 'RWY-02C',
    gateId: 'T3-101',
    departure: true,
    initialDelaySec: 0,
    plan: [{ typeId: 'a320neo', standId: 'T3-101', role: 'departure' }],
    objectives: [
      { id: 'taxi-hold', label: 'Taxi to the departure holding point' },
      { id: 'airborne', label: 'Complete the takeoff and become airborne' },
      { id: 'no-conflicts', label: 'Complete without traffic conflicts' },
    ],
    disruptions: [],
    emergency: null,
  },
  {
    id: 'heavy-traffic',
    name: 'Heavy airport traffic',
    description:
      'Four departures and an arrival compete for two active runways and the same taxiway network. Sequencing and holding-point discipline matter.',
    airportId: 'WSSS',
    typeId: 'a321neo',
    category: 'Traffic management',
    weatherPreset: 'headwind',
    weather: W('headwind'),
    runwayId: 'RWY-02C',
    gateId: 'T3-101',
    departure: true,
    initialDelaySec: 0,
    plan: [
      { typeId: 'a321neo', standId: 'T3-101', role: 'departure' },
      { typeId: 'b737-800', standId: 'T3-151', role: 'departure' },
      { typeId: 'a320neo', standId: 'T2-101', role: 'departure' },
      { typeId: 'b787-9', standId: 'T3-102', role: 'departure' },
      { typeId: 'a350-900', standId: 'T2-102', role: 'arrival' },
    ],
    objectives: [
      { id: 'taxi-hold', label: 'Move at least three aircraft to a holding point' },
      { id: 'no-conflicts', label: 'Avoid traffic conflicts while sequencing' },
      { id: 'airborne', label: 'Get a departure airborne' },
    ],
    disruptions: [],
    emergency: null,
  },
  {
    id: 'runway-closure',
    name: 'Runway closure',
    description:
      'Runway 02L/20R is closed for inspection. Departures must be reassigned to 02C and the taxi network rerouted.',
    airportId: 'WSSS',
    typeId: 'a320neo',
    category: 'Disruption',
    weatherPreset: 'standard',
    weather: W('standard'),
    runwayId: 'RWY-02C',
    gateId: 'T1-101',
    departure: true,
    initialDelaySec: 0,
    plan: [{ typeId: 'a320neo', standId: 'T1-101', role: 'departure' }],
    objectives: [
      { id: 'closed-runway', label: 'Operate with the runway closure in force' },
      { id: 'taxi-hold', label: 'Reach a usable runway holding point' },
      { id: 'airborne', label: 'Depart from the available runway' },
    ],
    disruptions: [{ kind: 'runway-closure', target: 'RWY-02L', atSec: 0, durationSec: 0 }],
    emergency: null,
  },
  {
    id: 'taxiway-obstruction',
    name: 'Taxiway obstruction',
    description:
      'A disabled vehicle blocks a main taxiway. The routing engine must find an alternative and the aircraft must hold clear of the obstruction.',
    airportId: 'EGLL',
    typeId: 'a320neo',
    category: 'Disruption',
    weatherPreset: 'wet',
    weather: W('wet'),
    runwayId: 'RWY-09R',
    gateId: 'T5-101',
    departure: true,
    initialDelaySec: 0,
    plan: [{ typeId: 'a320neo', standId: 'T5-101', role: 'departure' }],
    objectives: [
      { id: 'obstruction', label: 'Route around the blocked taxiway' },
      { id: 'taxi-hold', label: 'Reach the holding point' },
      { id: 'no-conflicts', label: 'Keep separation while rerouting' },
    ],
    disruptions: [{ kind: 'taxiway-closure', target: 'BLOCKED', atSec: 0, durationSec: 0 }],
    emergency: null,
  },
  {
    id: 'engine-failure',
    name: 'Engine failure on departure',
    description:
      'Engine 1 fails shortly after rotation. Manage the flight path, keep the aircraft under control and return for an approach.',
    airportId: 'WSSS',
    typeId: 'a320neo',
    category: 'Emergency',
    weatherPreset: 'standard',
    weather: W('standard'),
    runwayId: 'RWY-02C',
    gateId: 'T3-101',
    departure: true,
    initialDelaySec: 8,
    plan: [{ typeId: 'a320neo', standId: 'T3-101', role: 'departure' }],
    objectives: [
      { id: 'airborne', label: 'Get airborne before the failure' },
      { id: 'engine-contained', label: 'Keep the aircraft airborne after the failure' },
      { id: 'landed', label: 'Return and land the aircraft' },
    ],
    disruptions: [],
    emergency: 'engine-failure',
  },
  {
    id: 'crosswind-landing',
    name: 'Crosswind landing',
    description:
      '25 kt crosswind on 02C. Fly the approach, manage the drift and touch down within the crosswind guidance.',
    airportId: 'WSSS',
    typeId: 'a320neo',
    category: 'Landing',
    weatherPreset: 'crosswind',
    weather: W('crosswind'),
    runwayId: 'RWY-02C',
    gateId: 'T3-101',
    departure: false,
    initialDelaySec: 0,
    plan: [{ typeId: 'a320neo', standId: 'T3-101', role: 'arrival' }],
    objectives: [
      { id: 'landed', label: 'Land on the assigned runway' },
      { id: 'crosswind', label: 'Touch down with the crosswind within guidance' },
      { id: 'taxi-hold', label: 'Vacate and taxi to a stand' },
    ],
    disruptions: [],
    emergency: null,
  },
  {
    id: 'emergency-landing',
    name: 'Emergency landing',
    description:
      'Hydraulic failure in flight. Control authority is degraded; fly a stable approach and land.',
    airportId: 'OMDB',
    typeId: 'b777-300er',
    category: 'Emergency',
    weatherPreset: 'hot',
    weather: W('hot'),
    runwayId: 'RWY-12L',
    gateId: 'T3-101',
    departure: false,
    initialDelaySec: 5,
    plan: [{ typeId: 'b777-300er', standId: 'T3-101', role: 'arrival' }],
    objectives: [
      { id: 'landed', label: 'Land the aircraft' },
      { id: 'emergency-contained', label: 'Keep control authority above the minimum' },
      { id: 'taxi-hold', label: 'Vacate the runway' },
    ],
    disruptions: [],
    emergency: 'hydraulic-failure',
  },
  {
    id: 'weather-disruption',
    name: 'Airport weather disruption',
    description:
      'Thunderstorms reduce visibility to 2.5 km with a contaminated runway. Performance, routing and separation all degrade.',
    airportId: 'VHHH',
    typeId: 'a350-900',
    category: 'Weather',
    weatherPreset: 'contaminated',
    weather: W('contaminated'),
    runwayId: 'RWY-07L',
    gateId: 'T1-101',
    departure: true,
    initialDelaySec: 0,
    plan: [{ typeId: 'a350-900', standId: 'T1-101', role: 'departure' }],
    objectives: [
      { id: 'taxi-hold', label: 'Taxi in low visibility' },
      { id: 'airborne', label: 'Depart from the contaminated runway' },
      { id: 'no-conflicts', label: 'Maintain separation in reduced visibility' },
    ],
    disruptions: [],
    emergency: null,
  },
  {
    id: 'multiple-taxi',
    name: 'Multiple aircraft taxiing',
    description:
      'Five aircraft taxi simultaneously across Changi. Watch intersection reservations and holding-point queueing.',
    airportId: 'WSSS',
    typeId: 'a320neo',
    category: 'Traffic management',
    weatherPreset: 'standard',
    weather: W('standard'),
    runwayId: 'RWY-20C',
    gateId: 'T1-101',
    departure: true,
    initialDelaySec: 0,
    plan: [
      { typeId: 'a320neo', standId: 'T1-101', role: 'departure' },
      { typeId: 'b737-800', standId: 'T1-102', role: 'departure' },
      { typeId: 'a321neo', standId: 'T2-101', role: 'departure' },
      { typeId: 'b787-9', standId: 'T2-151', role: 'departure' },
      { typeId: 'a350-900', standId: 'T3-101', role: 'departure' },
    ],
    objectives: [
      { id: 'taxi-hold', label: 'Move three aircraft to holding points' },
      { id: 'no-conflicts', label: 'Complete without traffic conflicts' },
      { id: 'airborne', label: 'Get a departure airborne' },
    ],
    disruptions: [],
    emergency: null,
  },
  {
    id: 'systems-failure',
    name: 'Aircraft systems failure in flight',
    description:
      'Electrical failure at cruise. Instruments and autopilot degrade — fly manually and recover the aircraft to a landing.',
    airportId: 'EHAM',
    typeId: 'b737-max8',
    category: 'Emergency',
    weatherPreset: 'cold',
    weather: W('cold'),
    runwayId: 'RWY-18C',
    gateId: 'T2-101',
    departure: false,
    initialDelaySec: 4,
    plan: [{ typeId: 'b737-max8', standId: 'T2-101', role: 'arrival' }],
    objectives: [
      { id: 'landed', label: 'Land the aircraft manually' },
      { id: 'emergency-contained', label: 'Recover from the electrical failure' },
    ],
    disruptions: [],
    emergency: 'electrical-failure',
  },
];

/**
 * Custom scenarios are created at runtime, so they are registered here to let
 * the same evaluation and live-objective code serve both built-in and
 * user-authored scenarios. Without this, a custom scenario would silently be
 * scored against the first predefined scenario's objectives.
 */
const customScenarios = new Map<string, ScenarioSpec>();

export function registerScenario(spec: ScenarioSpec): ScenarioSpec {
  customScenarios.set(spec.id, spec);
  return spec;
}

export function getScenario(id: string): ScenarioSpec {
  return customScenarios.get(id) ?? SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}

export function objectiveList(spec: ScenarioSpec): ScenarioObjective[] {
  return spec.objectives.map((o) => ({ id: o.id, label: o.label, met: false }));
}

/**
 * Build a world for a scenario: airport, weather, aircraft, initial routes,
 * closures and emergency injection.
 */
export function buildScenarioWorld(spec: ScenarioSpec): World {
  let world = createWorld(spec.airportId, spec.weather);

  const spawned: SimAircraft[] = [];
  for (const item of spec.plan) {
    const result = spawnAircraft(world, {
      typeId: item.typeId,
      standId: item.standId,
      callsign: item.callsign,
    });
    world = result.world;
    spawned.push(result.aircraft);
  }

  world.scenario = {
    scenarioId: spec.id,
    startedAt: 0,
    finishedAt: null,
    actions: [
      { t: 0, action: `Scenario started: ${spec.name}` },
      { t: 0, action: `Airport ${spec.airportId}, weather ${spec.weatherPreset}` },
    ],
    objectives: objectiveList(spec),
    score: 0,
    grade: '—',
    notes: [],
  };

  // Closures first so routing already accounts for them.
  for (const d of spec.disruptions) {
    if (d.kind === 'runway-closure') {
      world.closedRunways = [...world.closedRunways, d.target];
      const status = world.runwayStatus.find((s) => s.runwayId === d.target);
      if (status) {
        status.closed = true;
        status.reason = 'Closed for inspection';
      }
    }
    if (d.kind === 'taxiway-closure') {
      const blocked = pickBlockingEdge(world);
      if (blocked) {
        world.closedEdges = [...world.closedEdges, blocked];
        logScenarioEvent(world, `Taxiway ${edgeName(world, blocked)} blocked by a disabled vehicle`);
      }
    }
  }

  const runway = world.airportId
    ? world.runwayStatus.find((s) => s.runwayId === spec.runwayId)
    : undefined;
  const runwayId = spec.runwayId ?? world.runwayStatus[0]?.runwayId ?? null;
  const designator = designatorFor(spec, runwayId, runway ? !runway.closed : true);

  for (const aircraft of world.aircraft) {
    if (spec.departure) {
      if (runwayId) {
        world = assignRouteToRunway(world, aircraft.id, runwayId, designator);
      }
    } else {
      if (runwayId) {
        world = setupApproach(world, aircraft.id, runwayId, designator);
      }
    }
  }

  if (!spec.departure) {
    world.clock.paused = false;
  }

  // Arm the scenario emergency. Departure failures wait until the aircraft is
  // airborne; arrival failures fire on the approach, keeping its phase.
  if (spec.emergency) {
    const target = world.aircraft[0];
    if (target) {
      world.pendingTriggers = [
        ...world.pendingTriggers,
        {
          aircraftId: target.id,
          kind: spec.emergency,
          atSec: world.clock.time + spec.initialDelaySec,
          timing: spec.departure ? 'after-takeoff' : 'on-approach',
        },
      ];
      logScenarioEvent(
        world,
        `Emergency armed: ${spec.emergency.replace(/-/g, ' ')} — ${
          spec.departure ? 'after rotation' : `in ${spec.initialDelaySec} s on approach`
        }`,
      );
    }
  }

  logScenarioEvent(world, `Objectives: ${spec.objectives.map((o) => o.label).join('; ')}`);
  return world;
}

function edgeName(world: World, edgeId: string): string {
  const airport = world.airportId;
  void airport;
  return edgeId;
}

function designatorFor(spec: ScenarioSpec, runwayId: string | null, _open: boolean): string {
  void _open;
  if (!runwayId) return '02C';
  const map: Record<string, string> = {
    'RWY-02L': '02L',
    'RWY-02C': '02C',
    'RWY-02R': '02R',
    'RWY-09L': '09L',
    'RWY-09R': '09R',
    'RWY-12L': '12L',
    'RWY-12R': '12R',
    'RWY-07L': '07L',
    'RWY-07R': '07R',
    'RWY-18R': '18R',
    'RWY-18C': '18C',
    'RWY-18L': '18L',
    'RWY-07C': '07C',
    'RWY-16R': '16R',
  };
  void spec;
  return map[runwayId] ?? runwayId.replace('RWY-', '');
}

function pickBlockingEdge(world: World): string | null {
  const airport = world.airportId;
  void airport;
  const candidates = world.aircraft.find((a) => a.route && a.route.edgeIds.length > 6);
  if (!candidates?.route) return null;
  const mid = Math.floor(candidates.route.edgeIds.length * 0.55);
  return candidates.route.edgeIds[mid] ?? null;
}

/* ------------------------------------------------------------------ */
/* Evaluation                                                         */
/* ------------------------------------------------------------------ */

export interface ScenarioEvaluation {
  objectives: ScenarioObjective[];
  score: number;
  grade: string;
  notes: string[];
}

export function evaluateScenario(world: World, spec: ScenarioSpec): ScenarioEvaluation {
  const notes: string[] = [];
  const met = new Set<string>();
  const aircraft = world.aircraft;
  const any = (predicate: (a: SimAircraft) => boolean) => aircraft.some(predicate);

  for (const objective of spec.objectives) {
    switch (objective.id) {
      case 'taxi-hold':
        if (spec.plan.filter((p) => p.role === 'departure').length > 1) {
          if (aircraft.filter((a) => a.phase === 'holding' || a.phase === 'lineup' || a.motion === 'air').length >= 3) {
            met.add(objective.id);
          }
        } else if (any((a) => ['holding', 'lineup', 'takeoff-roll', 'climb', 'cruise', 'arrived', 'taxi-in'].includes(a.phase))) {
          met.add(objective.id);
        }
        break;
      case 'airborne':
        if (world.stats.takeoffs > 0 || any((a) => a.motion === 'air')) met.add(objective.id);
        break;
      case 'landed':
        if (world.stats.landings > 0 || any((a) => ['rollout', 'taxi-in', 'arrived'].includes(a.phase))) {
          met.add(objective.id);
        }
        break;
      case 'no-conflicts':
        if (world.stats.conflictsDetected === 0) met.add(objective.id);
        else notes.push(`${world.stats.conflictsDetected} traffic conflict(s) detected.`);
        break;
      case 'closed-runway':
        if (world.runwayStatus.some((s) => s.closed)) met.add(objective.id);
        break;
      case 'obstruction':
        if (world.closedEdges.length === 0 || world.events.some((e) => e.message.toLowerCase().includes('rerouted'))) {
          met.add(objective.id);
        }
        break;
      case 'engine-contained':
        if (any((a) => a.motion === 'air' && a.altitudeFt > 500)) met.add(objective.id);
        break;
      case 'emergency-contained':
        if (any((a) => a.systems.controlAuthority > 0.3)) met.add(objective.id);
        break;
      case 'crosswind':
        if (any((a) => ['rollout', 'taxi-in', 'arrived'].includes(a.phase))) met.add(objective.id);
        break;
      default:
        break;
    }
  }

  const objectives = spec.objectives.map((o) => ({ ...o, met: met.has(o.id) }));
  const metCount = objectives.filter((o) => o.met).length;
  const conflictPenalty = Math.min(30, world.stats.conflictsDetected * 5);
  const score = Math.max(0, Math.round((metCount / objectives.length) * 100 - conflictPenalty));
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'E';
  if (metCount < objectives.length) {
    notes.push(`${objectives.length - metCount} objective(s) not completed.`);
  }
  return { objectives, score, grade, notes };
}

/**
 * Re-evaluate the active scenario against the current world state. Called by
 * the simulation loop so objectives tick over during the run instead of only
 * when the user presses Evaluate. Returns the same world when nothing changed
 * to avoid pointless re-renders.
 */
export function refreshScenario(world: World): World {
  const run = world.scenario;
  if (!run || run.finishedAt !== null) return world;
  const evaluation = evaluateScenario(world, getScenario(run.scenarioId));
  const metById = new Map(run.objectives.map((o) => [o.id, o.met]));
  const changed =
    evaluation.score !== run.score || evaluation.objectives.some((o) => o.met !== metById.get(o.id));
  if (!changed) return world;
  return {
    ...world,
    scenario: { ...run, objectives: evaluation.objectives, score: evaluation.score, grade: evaluation.grade },
  };
}

export function scenarioSummary(spec: ScenarioSpec): string {
  const preset = WEATHER_PRESETS.find((p) => p.id === spec.weatherPreset);
  return `${spec.airportId} · ${spec.typeId.toUpperCase()} · ${preset?.name ?? spec.weatherPreset}`;
}

export type { ScenarioRun };
