import { create } from 'zustand';
import type { AircraftType, FlightControls, ReportRecord, SimAircraft, WeatherState } from '../types';
import {
  assignRouteToRunway,
  assignRouteToStand,
  clearTakeoff,
  createWorld,
  deriveAirportStatus,
  lineUpAircraft,
  logScenarioEvent,
  makeEvent,
  setupApproach,
  spawnAircraft,
  spawnEmergencyVehicle,
  stepWorld,
  toggleEdgeClosure,
  toggleRunwayClosure,
  triggerEmergency,
  type World,
} from '../simulation/engine';
import { DEFAULT_WEATHER, weatherFromPreset as presetWeather } from '../simulation/weather';
import { FixedStepAccumulator, FIXED_DT } from '../simulation/clock';
import { buildScenarioWorld, evaluateScenario, getScenario, refreshScenario } from '../simulation/scenarios';
import { getAirport } from '../data/airports';
import { getAircraftType } from '../data/aircraft';
import { clamp } from '../algorithms/geometry';

export interface RunwayIQState {
  runwayId: string;
  designator: string;
  typeId: string;
  mode: 'takeoff' | 'landing';
  weightKg: number;
  slopePercent: number;
  thrust: number;
  flap: number;
  braking: 'low' | 'medium' | 'high';
  surface: WeatherState['runwayCondition'];
}

export interface ComparisonScenario {
  id: string;
  name: string;
  temperatureC: number;
  headwindKt: number;
  surface: WeatherState['runwayCondition'];
  weightKg: number;
}

export interface AppState {
  world: World;
  selectedAircraftId: string | null;
  focusAircraftId: string | null;
  selectedRunwayId: string | null;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  selectedStandId: string | null;
  selectedBuildingId: string | null;
  activeModule: string;
  notice: string | null;
  reports: ReportRecord[];
  runwayiq: RunwayIQState;
  comparisons: ComparisonScenario[];
  comparisonResultsOpen: boolean;
  replay: { active: boolean; t: number; playing: boolean };

  tick: (realSeconds: number) => void;
  setPaused: (paused: boolean) => void;
  setSpeed: (speed: number) => void;
  resetSimulation: () => void;
  setAirport: (airportId: string) => void;
  setWeather: (patch: Partial<WeatherState>) => void;
  applyWeatherPreset: (presetId: string) => void;
  setModule: (module: string) => void;
  notify: (message: string | null) => void;

  selectAircraft: (id: string | null) => void;
  focusAircraft: (id: string | null) => void;
  selectRunway: (id: string | null) => void;
  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  selectStand: (id: string | null) => void;
  selectBuilding: (id: string | null) => void;

  spawn: (typeId: string, standId?: string, callsign?: string) => void;
  removeAircraft: (id: string) => void;
  taxiToRunway: (aircraftId: string, runwayId: string, designator: string) => void;
  taxiToStand: (aircraftId: string, standId: string) => void;
  lineUp: (aircraftId: string) => void;
  clearForTakeoff: (aircraftId: string) => void;
  configureApproach: (aircraftId: string, runwayId: string, designator: string) => void;

  toggleEdge: (edgeId: string) => void;
  toggleRunway: (runwayId: string) => void;
  dispatchVehicle: (nodeId: string) => void;

  setControl: (aircraftId: string, patch: Partial<FlightControls>) => void;
  setAp: (aircraftId: string, patch: Partial<SimAircraft['ap']>) => void;
  toggleBattery: (aircraftId: string) => void;
  toggleEngine: (aircraftId: string, index: number) => void;
  toggleGear: (aircraftId: string) => void;
  setFlaps: (aircraftId: string, flaps: number) => void;
  toggleAutopilot: (aircraftId: string) => void;
  toggleAutothrust: (aircraftId: string) => void;
  toggleParkBrake: (aircraftId: string) => void;
  setThrottle: (aircraftId: string, value: number) => void;
  declareEmergency: (aircraftId: string, kind: string) => void;
  clearFailures: (aircraftId: string) => void;

  loadScenario: (scenarioId: string) => void;
  finishScenario: () => void;
  setReplay: (patch: Partial<AppState['replay']>) => void;

  setRunwayIQ: (patch: Partial<RunwayIQState>) => void;
  addComparison: () => void;
  removeComparison: (id: string) => void;
  setComparison: (id: string, patch: Partial<ComparisonScenario>) => void;
  setComparisonOpen: (open: boolean) => void;
  addReport: (report: Omit<ReportRecord, 'id' | 'createdAt'>) => void;
  clearReports: () => void;
}

const accumulator = new FixedStepAccumulator(FIXED_DT, 40);

function cloneWorld(w: World): World {
  return {
    ...w,
    weather: { ...w.weather },
    aircraft: w.aircraft.map((a) => ({
      ...a,
      systems: {
        ...a.systems,
        engineRunning: [...a.systems.engineRunning],
        engineN1: [...a.systems.engineN1],
        engineN2: [...a.systems.engineN2],
        engineEgtC: [...a.systems.engineEgtC],
        hydraulicPressurePsi: [...a.systems.hydraulicPressurePsi],
        failures: [...a.systems.failures],
      },
      controls: { ...a.controls },
      ap: { ...a.ap },
    })),
    events: [...w.events],
    runwayStatus: w.runwayStatus.map((s) => ({ ...s })),
    conflicts: [...w.conflicts],
    closedEdges: [...w.closedEdges],
    closedRunways: [...w.closedRunways],
    vehicles: w.vehicles.map((v) => ({ ...v })),
    stats: { ...w.stats },
    scenario: w.scenario
      ? {
          ...w.scenario,
          objectives: w.scenario.objectives.map((o) => ({ ...o })),
          actions: [...w.scenario.actions],
          notes: [...w.scenario.notes],
        }
      : null,
    replay: w.replay,
    pendingTriggers: w.pendingTriggers.map((t) => ({ ...t })),
  };
}

function withWorld(state: AppState, world: World): Partial<AppState> {
  return { world };
}

const initialWorld = createWorld('WSSS', DEFAULT_WEATHER);

export const useSimStore = create<AppState>((set, get) => ({
  world: initialWorld,
  selectedAircraftId: null,
  focusAircraftId: null,
  selectedRunwayId: initialWorld.runwayStatus[1]?.runwayId ?? null,
  selectedNodeId: null,
  selectedEdgeId: null,
  selectedStandId: null,
  selectedBuildingId: null,
  activeModule: 'overview',
  notice: null,
  reports: [],
  runwayiq: {
    runwayId: 'RWY-02C',
    designator: '02C',
    typeId: 'a320neo',
    mode: 'takeoff',
    weightKg: 70000,
    slopePercent: 0,
    thrust: 1,
    flap: 1,
    braking: 'medium',
    surface: 'dry',
  },
  comparisons: [
    { id: 'A', name: 'Scenario A', temperatureC: 20, headwindKt: 5, surface: 'dry', weightKg: 70000 },
    { id: 'B', name: 'Scenario B', temperatureC: 35, headwindKt: 0, surface: 'dry', weightKg: 70000 },
    { id: 'C', name: 'Scenario C', temperatureC: 35, headwindKt: -10, surface: 'wet', weightKg: 70000 },
  ],
  comparisonResultsOpen: false,
  replay: { active: false, t: 0, playing: false },

  tick: (realSeconds) => {
    const state = get();
    if (state.world.clock.paused) return;
    const steps = accumulator.advance(realSeconds, state.world.clock.speed);
    if (steps <= 0) return;
    let world = state.world;
    for (let i = 0; i < steps; i++) world = stepWorld(world, FIXED_DT);
    // Keep scenario objectives in step with the simulation rather than only
    // recomputing them when the user presses Evaluate.
    world = refreshScenario(world);
    set({ world });
  },

  setPaused: (paused) => {
    const world = { ...get().world, clock: { ...get().world.clock, paused } };
    if (!paused) accumulator.reset();
    set({ world });
  },

  setSpeed: (speed) => {
    const world = { ...get().world, clock: { ...get().world.clock, speed } };
    set({ world });
  },

  resetSimulation: () => {
    const { world } = get();
    accumulator.reset();
    set({
      world: createWorld(world.airportId, world.weather),
      selectedAircraftId: null,
      focusAircraftId: null,
      replay: { active: false, t: 0, playing: false },
      notice: 'Simulation reset',
    });
  },

  setAirport: (airportId) => {
    const state = get();
    accumulator.reset();
    const airport = getAirport(airportId);
    set({
      world: createWorld(airport.id, state.world.weather),
      selectedAircraftId: null,
      focusAircraftId: null,
      selectedRunwayId: airport.runways[0]?.id ?? null,
      selectedNodeId: null,
      selectedEdgeId: null,
      selectedStandId: null,
      replay: { active: false, t: 0, playing: false },
      runwayiq: {
        ...state.runwayiq,
        runwayId: airport.runways[0]?.id ?? state.runwayiq.runwayId,
        designator: airport.runways[0]?.designator ?? state.runwayiq.designator,
      },
    });
  },

  setWeather: (patch) => {
    const state = get();
    const weather: WeatherState = { ...state.world.weather, ...patch, preset: 'custom' };
    set({ world: { ...state.world, weather } });
  },

  applyWeatherPreset: (presetId) => {
    const state = get();
    const weather = presetWeather(presetId);
    const world = cloneWorld(state.world);
    world.weather = weather;
    logScenarioEvent(world, `Weather set to ${weather.preset} preset`);
    set({ world, runwayiq: { ...state.runwayiq, surface: weather.runwayCondition } });
  },

  setModule: (module) => set({ activeModule: module }),
  notify: (message) => set({ notice: message }),

  selectAircraft: (id) => set({ selectedAircraftId: id }),
  focusAircraft: (id) => set({ focusAircraftId: id, selectedAircraftId: id ?? get().selectedAircraftId }),
  selectRunway: (id) => set({ selectedRunwayId: id }),
  selectNode: (id) => set({ selectedNodeId: id, selectedEdgeId: null, selectedStandId: null }),
  selectEdge: (id) => set({ selectedEdgeId: id, selectedNodeId: null }),
  selectStand: (id) => set({ selectedStandId: id, selectedNodeId: null }),
  selectBuilding: (id) => set({ selectedBuildingId: id }),

  spawn: (typeId, standId, callsign) => {
    const state = get();
    const world = cloneWorld(state.world);
    const { world: next, aircraft } = spawnAircraft(world, { typeId, standId, callsign });
    set({ world: next, selectedAircraftId: aircraft.id, notice: `${aircraft.callsign} spawned at ${aircraft.standId}` });
  },

  removeAircraft: (id) => {
    const state = get();
    const world = cloneWorld(state.world);
    world.aircraft = world.aircraft.filter((a) => a.id !== id);
    set({
      world,
      selectedAircraftId: state.selectedAircraftId === id ? null : state.selectedAircraftId,
      focusAircraftId: state.focusAircraftId === id ? null : state.focusAircraftId,
    });
  },

  taxiToRunway: (aircraftId, runwayId, designator) => {
    const world = cloneWorld(get().world);
    const next = assignRouteToRunway(world, aircraftId, runwayId, designator);
    set({ world: next });
  },

  taxiToStand: (aircraftId, standId) => {
    const world = cloneWorld(get().world);
    const next = assignRouteToStand(world, aircraftId, standId);
    set({ world: next });
  },

  lineUp: (aircraftId) => {
    const world = cloneWorld(get().world);
    const result = lineUpAircraft(world, aircraftId);
    set({ world: result.world, notice: result.message });
  },

  clearForTakeoff: (aircraftId) => {
    const world = cloneWorld(get().world);
    clearTakeoff(world, aircraftId);
    set({ world, notice: 'Takeoff clearance issued' });
  },

  configureApproach: (aircraftId, runwayId, designator) => {
    const world = cloneWorld(get().world);
    setupApproach(world, aircraftId, runwayId, designator);
    set({ world, focusAircraftId: aircraftId, notice: 'Aircraft established on final' });
  },

  toggleEdge: (edgeId) => {
    const world = cloneWorld(get().world);
    toggleEdgeClosure(world, edgeId);
    set({ world });
  },

  toggleRunway: (runwayId) => {
    const world = cloneWorld(get().world);
    toggleRunwayClosure(world, runwayId);
    set({ world });
  },

  dispatchVehicle: (nodeId) => {
    const world = cloneWorld(get().world);
    spawnEmergencyVehicle(world, nodeId);
    set({ world });
  },

  setControl: (aircraftId, patch) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId ? { ...a, controls: { ...a.controls, ...patch } } : a,
    );
    set({ world });
  },

  setAp: (aircraftId, patch) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId ? { ...a, ap: { ...a.ap, ...patch } } : a,
    );
    set({ world });
  },

  toggleBattery: (aircraftId) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId
        ? { ...a, systems: { ...a.systems, batteryOn: !a.systems.batteryOn } }
        : a,
    );
    set({ world });
  },

  toggleEngine: (aircraftId, index) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) => {
      if (a.id !== aircraftId) return a;
      const running = [...a.systems.engineRunning];
      running[index] = !running[index];
      return {
        ...a,
        systems: {
          ...a.systems,
          engineRunning: running,
          batteryOn: true,
        },
      };
    });
    set({ world });
  },

  toggleGear: (aircraftId) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId
        ? {
            ...a,
            systems: { ...a.systems, gearDown: !a.systems.gearDown },
            controls: { ...a.controls, gearDown: !a.controls.gearDown },
          }
        : a,
    );
    set({ world });
  },

  setFlaps: (aircraftId, flaps) => {
    const world = cloneWorld(get().world);
    const value = clamp(Math.round(flaps), 0, 4);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId
        ? { ...a, systems: { ...a.systems, flaps: value }, controls: { ...a.controls, flaps: value } }
        : a,
    );
    set({ world });
  },

  toggleAutopilot: (aircraftId) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId
        ? { ...a, systems: { ...a.systems, autopilotOn: !a.systems.autopilotOn } }
        : a,
    );
    set({ world });
  },

  toggleAutothrust: (aircraftId) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId
        ? { ...a, systems: { ...a.systems, autothrustOn: !a.systems.autothrustOn } }
        : a,
    );
    set({ world });
  },

  toggleParkBrake: (aircraftId) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId
        ? { ...a, systems: { ...a.systems, parkBrake: !a.systems.parkBrake } }
        : a,
    );
    set({ world });
  },

  setThrottle: (aircraftId, value) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId
        ? { ...a, controls: { ...a.controls, throttle: clamp(value, 0, 1) } }
        : a,
    );
    set({ world });
  },

  declareEmergency: (aircraftId, kind) => {
    const world = cloneWorld(get().world);
    const next = triggerEmergency(world, aircraftId, kind);
    logScenarioEvent(next, `Emergency declared: ${kind.replace(/-/g, ' ')}`);
    set({
      world: next,
      notice: `Emergency declared: ${kind.replace(/-/g, ' ')}`,
      selectedAircraftId: aircraftId,
      focusAircraftId: aircraftId,
    });
  },

  clearFailures: (aircraftId) => {
    const world = cloneWorld(get().world);
    world.aircraft = world.aircraft.map((a) =>
      a.id === aircraftId
        ? { ...a, systems: { ...a.systems, failures: [], gearDown: true } }
        : a,
    );
    set({ world, notice: 'Failures reset' });
  },

  loadScenario: (scenarioId) => {
    const spec = getScenario(scenarioId);
    accumulator.reset();
    const world = buildScenarioWorld(spec);
    world.clock.paused = false;
    const first = world.aircraft[0];
    set({
      world,
      selectedAircraftId: first?.id ?? null,
      focusAircraftId: first?.id ?? null,
      selectedRunwayId: spec.runwayId,
      activeModule: 'scenarios',
      notice: `Scenario loaded: ${spec.name}`,
      runwayiq: {
        ...get().runwayiq,
        runwayId: spec.runwayId ?? get().runwayiq.runwayId,
        designator: spec.runwayId?.replace('RWY-', '') ?? get().runwayiq.designator,
        typeId: spec.typeId,
      },
    });
  },

  finishScenario: () => {
    const state = get();
    const world = cloneWorld(state.world);
    if (!world.scenario) return;
    const spec = getScenario(world.scenario.scenarioId);
    const evaluation = evaluateScenario(world, spec);
    world.scenario = {
      ...world.scenario,
      finishedAt: world.clock.time,
      objectives: evaluation.objectives,
      score: evaluation.score,
      grade: evaluation.grade,
      notes: evaluation.notes,
      actions: [...world.scenario.actions, { t: world.clock.time, action: `Scenario evaluated: ${evaluation.score}/100` }],
    };
    world.clock = { ...world.clock, paused: true };
    const report: ReportRecord = {
      id: `RPT-${Date.now()}`,
      createdAt: world.clock.time,
      title: `${spec.name} — evaluation`,
      airportId: world.airportId,
      aircraftId: spec.typeId,
      scenarioId: spec.id,
      summary: `${evaluation.score}/100 (grade ${evaluation.grade}); objectives ${evaluation.objectives.filter((o) => o.met).length}/${evaluation.objectives.length}.`,
      details: {
        Airport: world.airportId,
        Scenario: spec.name,
        Score: evaluation.score,
        Grade: evaluation.grade,
        'Taxi time (min)': (world.stats.totalTaxiTimeSec / 60).toFixed(1),
        Conflicts: world.stats.conflictsDetected,
        'Sim time (s)': Math.round(world.clock.time),
      },
    };
    set({ world, reports: [report, ...state.reports], notice: `Scenario scored ${evaluation.score}/100 (${evaluation.grade})` });
  },

  setReplay: (patch) => set({ replay: { ...get().replay, ...patch } }),

  setRunwayIQ: (patch) => {
    const state = get();
    const next = { ...state.runwayiq, ...patch };
    if (patch.typeId) {
      const type = getAircraftType(patch.typeId);
      next.weightKg = next.mode === 'takeoff' ? Math.round(type.mtowKg * 0.9) : Math.round(type.mlwKg * 0.92);
    }
    set({ runwayiq: next });
  },

  addComparison: () => {
    const state = get();
    if (state.comparisons.length >= 3) {
      set({ notice: 'Up to three scenarios can be compared' });
      return;
    }
    const id = String.fromCharCode(65 + state.comparisons.length);
    set({
      comparisons: [
        ...state.comparisons,
        { id, name: `Scenario ${id}`, temperatureC: 20, headwindKt: 0, surface: 'dry', weightKg: state.runwayiq.weightKg },
      ],
    });
  },

  removeComparison: (id) => set({ comparisons: get().comparisons.filter((c) => c.id !== id) }),

  setComparison: (id, patch) =>
    set({
      comparisons: get().comparisons.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }),

  setComparisonOpen: (open) => set({ comparisonResultsOpen: open }),

  addReport: (report) =>
    set({
      reports: [
        { ...report, id: `RPT-${Date.now()}`, createdAt: get().world.clock.time },
        ...get().reports,
      ],
    }),

  clearReports: () => set({ reports: [] }),
}));

/* ------------------------------------------------------------------ */
/* Derived selectors                                                  */
/* ------------------------------------------------------------------ */

export function useAirport() {
  return getAirport(useSimStore((s) => s.world.airportId));
}

export function useSelectedAircraft(): SimAircraft | null {
  return useSimStore((s) => s.world.aircraft.find((a) => a.id === s.selectedAircraftId) ?? null);
}

export function useFocusAircraft(): SimAircraft | null {
  return useSimStore((s) => s.world.aircraft.find((a) => a.id === s.focusAircraftId) ?? null);
}

export function useAircraftType(id: string | undefined): AircraftType {
  return getAircraftType(id ?? 'a320neo');
}

export function useAirportStatus() {
  return deriveAirportStatus(useSimStore((s) => s.world));
}


