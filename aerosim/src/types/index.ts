/**
 * AEROSIM — shared domain types.
 *
 * Every module (Airport Explorer, TaxiSim, FlightDeck Challenge, RunwayIQ)
 * reads and writes these same entities, so there is one source of truth for
 * airport geometry, aircraft identity and simulation state.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export type GeomPoint = Vec2;

/* ------------------------------------------------------------------ */
/* Airports                                                            */
/* ------------------------------------------------------------------ */

export type RunwaySurface = 'asphalt' | 'concrete' | 'grass';

export interface Runway {
  id: string;
  /** e.g. "02L" — the lower-numbered (primary) direction. */
  designator: string;
  /** e.g. "20R" */
  reciprocal: string;
  /** True heading of the primary designator, degrees. */
  headingDeg: number;
  lengthM: number;
  widthM: number;
  elevationFt: number;
  surface: RunwaySurface;
  /** Centreline endpoints in local metres (x east, y north). */
  start: Vec2;
  end: Vec2;
  ils: boolean;
  /** Declared slopes in percent along the primary direction (illustrative). */
  slopePercent: number;
  dataQuality: 'reference' | 'illustrative';
}

export type TaxiNodeKind =
  | 'intersection'
  | 'stand'
  | 'holding'
  | 'runway-entry'
  | 'apron'
  | 'runway-crossing';

export interface TaxiNode {
  id: string;
  x: number;
  y: number;
  kind: TaxiNodeKind;
  label?: string;
  runwayId?: string;
  /** For holding points, the runway this position protects. */
  protectsRunwayId?: string;
}

export interface TaxiEdge {
  id: string;
  from: string;
  to: string;
  /** Taxiway designator, e.g. "B7". */
  name: string;
  widthM: number;
  kind: 'taxiway' | 'apron' | 'runway' | 'connector';
  /** Runways physically crossed by this segment. */
  crossesRunways: string[];
  lengthM: number;
}

export interface Stand {
  id: string;
  terminalId: string;
  x: number;
  y: number;
  headingDeg: number;
  /** Max wingspan accepted at the stand, metres. */
  maxWingspanM: number;
  category: 'narrowbody' | 'widebody' | 'heavy';
  nodeId: string;
  remote: boolean;
}

export type BuildingKind =
  | 'terminal'
  | 'hangar'
  | 'maintenance'
  | 'tower'
  | 'cargo'
  | 'fire'
  | 'fuel';

export interface Building {
  id: string;
  name: string;
  kind: BuildingKind;
  /** Closed polygon in local metres. */
  polygon: Vec2[];
  labelAt: Vec2;
  dataQuality: 'reference' | 'illustrative';
}

export interface TerminalInfo {
  id: string;
  name: string;
  stands: number;
}

export interface Airport {
  id: string;
  icao: string;
  iata: string;
  name: string;
  city: string;
  country: string;
  elevationFt: number;
  lat: number;
  lon: number;
  /** Magnetic variation, degrees east positive (illustrative). */
  magVarDeg: number;
  runways: Runway[];
  taxiNodes: TaxiNode[];
  taxiEdges: TaxiEdge[];
  stands: Stand[];
  buildings: Building[];
  terminals: TerminalInfo[];
  /** Local- metre bounds used by the map renderer. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Plain-language provenance note shown in the UI. */
  dataNote: string;
  /** Aprons/cargo areas drawn beneath the movement network. */
  pavements: { id: string; polygon: Vec2[]; kind: 'apron' | 'cargo' | 'maintenance' }[];
}

/* ------------------------------------------------------------------ */
/* Aircraft                                                            */
/* ------------------------------------------------------------------ */

export interface EngineSpec {
  model: string;
  count: number;
  /** Rated thrust per engine, kN. */
  maxThrustKN: number;
  type: 'turbofan' | 'turbofan-geared';
}

export interface AircraftType {
  id: string;
  manufacturer: string;
  model: string;
  icaoType: string;
  category: 'narrowbody' | 'widebody' | 'heavy';
  engines: EngineSpec;
  /** All masses in kilograms. Published reference values. */
  oewKg: number;
  mtowKg: number;
  mlwKg: number;
  mzfwKg: number;
  maxFuelKg: number;
  wingAreaM2: number;
  wingspanM: number;
  lengthM: number;
  heightM: number;
  /** Speeds in knots. */
  vmoKt: number;
  vappKt: number;
  vrefKt: number;
  vrKt: number;
  /** Aerodynamic coefficients for the simplified point-mass model. */
  aero: {
    cd0: number;
    inducedK: number;
    clAlphaPerDeg: number;
    clMax: number;
    /** Ground friction coefficient, dry. */
    mu: number;
  };
  /** Illustrative performance basis used by RunwayIQ. */
  perf: {
    /** Reference takeoff ground roll at MTOW, ISA, sea level, dry, zero wind. */
    refTakeoffGroundRollM: number;
    /** Reference landing ground roll at MLW, ISA, sea level, dry, zero wind. */
    refLandingGroundRollM: number;
    /** Reference approach speed used with the landing basis. */
    refApproachKt: number;
  };
  dataNote: string;
}

/* ------------------------------------------------------------------ */
/* Weather and environment (shared weather engine)                     */
/* ------------------------------------------------------------------ */

export interface WeatherState {
  temperatureC: number;
  qnhHpa: number;
  windDirectionDeg: number;
  windSpeedKt: number;
  visibilityM: number;
  precipitation: 'none' | 'rain' | 'snow' | 'thunderstorm';
  /** Runway surface state derived from precipitation. */
  runwayCondition: 'dry' | 'wet' | 'contaminated';
  cloudBaseFt: number;
  preset: string;
}

export interface EnvironmentPreset {
  id: string;
  name: string;
  description: string;
  weather: Omit<WeatherState, 'runwayCondition' | 'preset'>;
}

/* ------------------------------------------------------------------ */
/* Simulation                                                          */
/* ------------------------------------------------------------------ */

export type FlightPhase =
  | 'parked'
  | 'startup'
  | 'pushback'
  | 'taxi-out'
  | 'holding'
  | 'lineup'
  | 'takeoff-roll'
  | 'rotation'
  | 'climb'
  | 'cruise'
  | 'descent'
  | 'approach'
  | 'landing'
  | 'rollout'
  | 'taxi-in'
  | 'arrived'
  | 'emergency';

export type AircraftMotion = 'ground' | 'air';

export interface RoutePlan {
  nodeIds: string[];
  edgeIds: string[];
  points: Vec2[];
  /** Cumulative distance from route start, metres. */
  cumulative: number[];
  totalLengthM: number;
  cost: number;
  computedAt: number;
  reason: string;
}

export interface AircraftSystems {
  batteryOn: boolean;
  generatorsOnline: number;
  apuOn: boolean;
  engineRunning: boolean[];
  engineN1: number[];
  engineN2: number[];
  engineEgtC: number[];
  fuelOnBoardKg: number;
  hydraulicPressurePsi: number[];
  /** 0..1 — how much of the control surface authority remains available. */
  controlAuthority: number;
  gearDown: boolean;
  gearPosition: number;
  flaps: number;
  speedbrake: number;
  parkBrake: boolean;
  autopilotOn: boolean;
  autothrustOn: boolean;
  masterWarning: boolean;
  failures: string[];
}

export interface SimAircraft {
  id: string;
  callsign: string;
  typeId: string;
  airportId: string;
  /** Airline-ish operator code from the callsign, used for labels. */
  operator: string;
  motion: AircraftMotion;
  phase: FlightPhase;
  x: number;
  y: number;
  headingDeg: number;

  /** Ground speed along the taxi network, m/s. */
  groundSpeedMs: number;
  targetSpeedMs: number;
  /** True airspeed in knots. */
  iasKt: number;
  altitudeFt: number;
  verticalSpeedFpm: number;
  pitchDeg: number;
  rollDeg: number;

  gateId: string | null;
  standId: string | null;
  runwayId: string | null;
  assignedRunwayEnd: string | null;

  route: RoutePlan | null;
  routeIndex: number;
  distanceAlongRouteM: number;
  targetNodeId: string | null;
  targetLabel: string | null;

  /** Current taxi edge reservation. */
  currentEdgeId: string | null;
  nextEdgeId: string | null;
  holdingReason: string | null;
  holdsAtNodeId: string | null;
  /** Set while the aircraft is cleared onto / across a runway. */
  runwayClearance: boolean;

  systems: AircraftSystems;
  /** Manual control inputs from the flight deck. */
  controls: FlightControls;
  /** Autopilot target selections (FCU). */
  ap: { altitudeFt: number; headingDeg: number; speedKt: number };

  scheduledDeparture: number | null;
  scheduledArrival: number | null;
  origin: string;
  destination: string;
  blockTimeSec: number;
  taxiStartTime: number | null;
  taxiTimeSec: number;
  delaySec: number;
  createdAt: number;
  landedAt: number | null;
  conflictCount: number;
}

export interface FlightControls {
  pitchInput: number; // -1..1, + = nose up
  rollInput: number; // -1..1
  yawInput: number; // -1..1
  throttle: number; // 0..1
  flaps: number; // 0..4
  speedbrake: number; // 0..1
  gearDown: boolean;
}

export interface SimEvent {
  id: string;
  /** Simulation time, seconds. */
  t: number;
  severity: 'info' | 'caution' | 'warning' | 'critical';
  category: 'ground' | 'runway' | 'flight' | 'system' | 'weather' | 'scenario';
  aircraftId?: string;
  callsign?: string;
  message: string;
}

export interface RunwayStatus {
  runwayId: string;
  closed: boolean;
  reason: string | null;
  occupiedBy: string | null;
  /** Aircraft given a takeoff/landing clearance on this runway. */
  clearedFor: string | null;
  utilizationSec: number;
  movements: number;
}

export interface TrafficConflict {
  id: string;
  aircraftA: string;
  aircraftB: string;
  nodeId: string;
  x: number;
  y: number;
  distanceM: number;
  detectedAt: number;
  severity: 'advisory' | 'severe';
  resolved: boolean;
}

export interface ClockState {
  /** Simulation elapsed time in seconds. */
  time: number;
  tick: number;
  speed: number;
  paused: boolean;
  /** Fixed physics timestep, seconds. */
  dt: number;
}

export interface ScenarioObjective {
  id: string;
  label: string;
  met: boolean;
}

export interface ScenarioDefinition {
  id: string;
  name: string;
  description: string;
  airportId: string;
  typeId: string;
  category: string;
  weatherPreset: string;
  weather: WeatherState;
  runwayId: string | null;
  gateId: string | null;
  departure: boolean;
  initialDelaySec: number;
  objectives: { id: string; label: string }[];
  disruptions: { kind: string; target: string; atSec: number; durationSec: number }[];
  emergency: EmergencyKind | null;
}

export type EmergencyKind =
  | 'engine-failure'
  | 'hydraulic-failure'
  | 'electrical-failure'
  | 'gear-malfunction'
  | 'bird-strike'
  | 'windshear'
  | 'instrument-failure'
  | 'runway-excursion'
  | null;

export interface ScenarioRun {
  scenarioId: string;
  startedAt: number;
  finishedAt: number | null;
  actions: { t: number; action: string }[];
  objectives: ScenarioObjective[];
  score: number;
  grade: string;
  notes: string[];
}

export interface ReportRecord {
  id: string;
  createdAt: number;
  title: string;
  airportId: string;
  aircraftId: string;
  scenarioId: string | null;
  summary: string;
  details: Record<string, string | number>;
}
