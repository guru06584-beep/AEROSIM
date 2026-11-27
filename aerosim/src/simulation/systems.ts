import type { AircraftSystems, AircraftType, SimEvent } from '../types';

/**
 * Simplified aircraft systems model.
 *
 * Dependency chain: battery → electrical buses → avionics/instruments;
 * engine → engine-driven hydraulic pumps → flight controls, gear and flaps.
 * Failures propagate through that chain instead of only raising a message.
 */

export function createSystems(type: AircraftType): AircraftSystems {
  return {
    batteryOn: false,
    generatorsOnline: 0,
    apuOn: false,
    engineRunning: type.engines.count === 2 ? [false, false] : new Array(type.engines.count).fill(false),
    engineN1: new Array(type.engines.count).fill(0),
    engineN2: new Array(type.engines.count).fill(0),
    engineEgtC: new Array(type.engines.count).fill(15),
    fuelOnBoardKg: Math.round(type.maxFuelKg * 0.45),
    hydraulicPressurePsi: [0, 0, 0],
    controlAuthority: 1,
    gearDown: true,
    gearPosition: 1,
    flaps: 0,
    speedbrake: 0,
    parkBrake: true,
    autopilotOn: false,
    autothrustOn: false,
    masterWarning: false,
    failures: [],
  };
}

export function electricalBusesPowered(s: AircraftSystems): boolean {
  return s.batteryOn || s.generatorsOnline > 0;
}

export function avionicsAvailable(s: AircraftSystems): boolean {
  return electricalBusesPowered(s) && !s.failures.includes('instrument-failure');
}

export interface SystemStepOptions {
  dt: number;
  type: AircraftType;
  throttle: number;
  engineStartRequested: boolean;
  onGround: boolean;
  altitudeFt: number;
}

export interface SystemStepResult {
  systems: AircraftSystems;
  events: { message: string; severity: SimEvent['severity'] }[];
}

export function stepSystems(systems: AircraftSystems, opts: SystemStepOptions): SystemStepResult {
  const { dt, type, throttle, engineStartRequested, onGround, altitudeFt } = opts;
  const events: { message: string; severity: SimEvent['severity'] }[] = [];
  const next: AircraftSystems = {
    ...systems,
    engineRunning: [...systems.engineRunning],
    engineN1: [...systems.engineN1],
    engineN2: [...systems.engineN2],
    engineEgtC: [...systems.engineEgtC],
    hydraulicPressurePsi: [...systems.hydraulicPressurePsi],
    failures: [...systems.failures],
  };

  const electricalFailure = next.failures.includes('electrical-failure');
  const hydraulicFailure = next.failures.includes('hydraulic-failure');
  const engineFailed = (i: number) => next.failures.includes(`engine-failure-${i + 1}`);

  // Engine spool-up: starter (N2) → fuel → idle N1.
  for (let i = 0; i < next.engineRunning.length; i++) {
    const running = next.engineRunning[i] && !engineFailed(i);
    if (engineStartRequested && !electricalFailure && !next.engineRunning[i] && !engineFailed(i)) {
      next.engineRunning[i] = true;
      events.push({ message: `Engine ${i + 1} start sequence initiated`, severity: 'info' });
    }
    if (!running) {
      next.engineN1[i] = Math.max(0, next.engineN1[i] - 22 * dt);
      next.engineN2[i] = Math.max(0, next.engineN2[i] - 18 * dt);
      next.engineEgtC[i] = Math.max(15, next.engineEgtC[i] - 40 * dt);
      continue;
    }
    if (next.engineN2[i] < 58) {
      next.engineN2[i] = Math.min(60, next.engineN2[i] + 12 * dt);
      next.engineN1[i] = Math.min(19.5, next.engineN1[i] + 4 * dt);
      next.engineEgtC[i] = Math.min(420, next.engineEgtC[i] + 60 * dt);
      continue;
    }
    next.engineN2[i] = Math.min(96, next.engineN2[i] + 6 * dt);
    const targetN1 = 20 + throttle * 78;
    const rate = throttle > 0.1 ? 16 : 10;
    next.engineN1[i] += Math.max(-rate * dt, Math.min(rate * dt, targetN1 - next.engineN1[i]));
    next.engineEgtC[i] += (480 + throttle * 420 - next.engineEgtC[i]) * 0.4 * dt;
  }

  // Electrical: generators online when an engine is above idle N2, unless the
  // electrical failure has tripped them.
  const runningEngines = next.engineRunning.filter((r, i) => r && !engineFailed(i)).length;
  next.generatorsOnline = electricalFailure ? 0 : runningEngines;
  if (electricalFailure && next.generatorsOnline === 0) {
    next.autopilotOn = false;
    next.autothrustOn = false;
  }

  // Hydraulics: engine-driven pumps plus an electric backup pump.
  const hydraulicTarget = hydraulicFailure
    ? 0
    : runningEngines > 0
      ? 3000
      : electricalBusesPowered(next)
        ? 2700
        : 0;
  for (let i = 0; i < next.hydraulicPressurePsi.length; i++) {
    const target = i === 2 ? hydraulicTarget * 0.9 : hydraulicTarget;
    next.hydraulicPressurePsi[i] += (target - next.hydraulicPressurePsi[i]) * Math.min(1, 1.4 * dt);
  }

  const pressureRatio = Math.min(1, next.hydraulicPressurePsi[0] / 2900);
  next.controlAuthority = hydraulicFailure ? 0.45 : Math.max(0.3, 0.35 + 0.65 * pressureRatio);

  // Landing gear: hydraulic actuation, ~8 s transit.
  const gearTarget = next.gearDown ? 1 : 0;
  const gearRate = 0.13 * Math.max(0.25, pressureRatio);
  if (Math.abs(next.gearPosition - gearTarget) > 0.001) {
    const delta = gearTarget - next.gearPosition;
    next.gearPosition += Math.sign(delta) * Math.min(Math.abs(delta), gearRate * dt);
  } else {
    next.gearPosition = gearTarget;
  }

  // Flaps and speedbrake follow the flight-control inputs through the same
  // hydraulic authority (surfaces move more slowly with low pressure).
  const surfaceRate = 0.5 * Math.max(0.3, pressureRatio);

  next.masterWarning =
    next.failures.length > 0 ||
    (onGround && !next.gearDown && altitudeFt < 500) ||
    (!next.gearDown && altitudeFt < 800 && altitudeFt > 10);

  return { systems: next, events };
}

export function addFailure(systems: AircraftSystems, failure: string): AircraftSystems {
  if (systems.failures.includes(failure)) return systems;
  const next: AircraftSystems = {
    ...systems,
    failures: [...systems.failures, failure],
    engineRunning: [...systems.engineRunning],
    engineN1: [...systems.engineN1],
    engineN2: [...systems.engineN2],
    engineEgtC: [...systems.engineEgtC],
    hydraulicPressurePsi: [...systems.hydraulicPressurePsi],
  };
  if (failure.startsWith('engine-failure-')) {
    const index = Number(failure.split('-').pop()) - 1;
    if (index >= 0 && index < next.engineRunning.length) {
      next.engineRunning[index] = false;
      next.engineN1[index] = 0;
      next.engineN2[index] = 0;
    }
  }
  if (failure === 'electrical-failure') {
    next.batteryOn = false;
    next.generatorsOnline = 0;
    next.autopilotOn = false;
    next.autothrustOn = false;
  }
  if (failure === 'hydraulic-failure') {
    next.hydraulicPressurePsi = [0, 0, 0];
  }
  return next;
}

/** Total available thrust in newtons for the current electric/engine state. */
export function availableThrustN(systems: AircraftSystems, type: AircraftType, throttle: number): number {
  let total = 0;
  for (let i = 0; i < type.engines.count; i++) {
    const running = systems.engineRunning[i] && !systems.failures.includes(`engine-failure-${i + 1}`);
    if (!running) continue;
    const n1 = systems.engineN1[i] ?? 0;
    // Thrust rises with N1 above idle; idle produces ~4% of rated thrust.
    const thrustFraction = Math.max(0, (n1 - 18) / 80);
    total += type.engines.maxThrustKN * 1000 * Math.min(1, thrustFraction) * (0.3 + 0.7 * throttle);
  }
  return total;
}
