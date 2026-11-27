import type { AircraftSystems, AircraftType, SimAircraft, WeatherState } from '../types';
import {
  airDensityKgM3,
  knotsToMs,
  msToKnots,
  pressureAltitudeFt,
} from '../algorithms/atmosphere';
import { clamp, headingUnit, normalizeHeading } from '../algorithms/geometry';

/**
 * Simplified point-mass flight model.
 *
 * Forces: thrust T, drag D = ½ρV²S·CD, lift L = ½ρV²S·CL, weight W = mg and,
 * on the ground, rolling/braking friction μ·(W − L).
 *
 *   CD = CD0 + k·CL² + CD_gear + CD_flap + CD_speedbrake
 *   CL = CLα · (α + 2°) + 0.28·flaps + 0.15   (clamped at CLmax)
 *   a  = (T − D − F_friction) / m
 *   ROC = (T − D) · V / W                     (excess-power climb)
 *
 * This is an engineering teaching model, not a certified flight model.
 */

export interface FlightStepResult {
  aircraft: SimAircraft;
  onGround: boolean;
  touchdown: boolean;
  liftOff: boolean;
  stalled: boolean;
}

const G = 9.80665;
export const POUNDS_PER_KG = 2.20462;

export function estimateMassKg(type: AircraftType, aircraft: SimAircraft): number {
  const fuel = aircraft.systems.fuelOnBoardKg;
  const payload = Math.max(0, type.mtowKg - type.oewKg - type.maxFuelKg) * 0.7;
  return type.oewKg + payload * 0.9 + fuel;
}

export function stepFlight(
  aircraft: SimAircraft,
  type: AircraftType,
  systems: AircraftSystems,
  controls: SimAircraft['controls'],
  weather: WeatherState,
  dt: number,
  throttleOverride?: number,
): FlightStepResult {
  const weightKg = estimateMassKg(type, aircraft);
  const mass = weightKg;
  const weightN = mass * G;
  const pressureAlt =
    aircraft.altitudeFt + pressureAltitudeFt(0, weather.qnhHpa);
  const rho = airDensityKgM3(pressureAlt, weather.temperatureC);

  // Speed: the model tracks true airspeed; indicated ≈ TAS at these altitudes.
  let tasMs = Math.max(0, knotsToMs(aircraft.iasKt));

  const authority = systems.controlAuthority;
  const flaps = clamp(Math.round(controls.flaps), 0, 4);
  const gearDown = controls.gearDown || systems.gearPosition > 0.02;
  const brake = clamp(controls.speedbrake, 0, 1);
  const throttle = clamp(throttleOverride ?? controls.throttle, 0, 1);

  // Engine thrust with altitude lapse.
  let thrustN = 0;
  for (let i = 0; i < type.engines.count; i++) {
    if (!systems.engineRunning[i] || systems.failures.includes(`engine-failure-${i + 1}`)) continue;
    const n1 = systems.engineN1[i] ?? 0;
    const thrustFraction = Math.max(0, (n1 - 18) / 80);
    const lapse = Math.pow(Math.max(0.2, 1 - 0.00002 * aircraft.altitudeFt), 1);
    thrustN += type.engines.maxThrustKN * 1000 * Math.min(1, thrustFraction) * (0.15 + 0.85 * throttle) * lapse;
  }

  const onGround = aircraft.altitudeFt <= 1 && aircraft.motion === 'ground';

  // Angle of attack: pitch minus flight path angle. On the ground the aircraft
  // sits at zero pitch until rotation.
  const flightPathRad = Math.atan2(aircraft.verticalSpeedFpm / 196.85, Math.max(10, tasMs));
  const aoaDeg = clamp(aircraft.pitchDeg - (flightPathRad * 180) / Math.PI, -4, 18);
  const cl = clamp(
    type.aero.clAlphaPerDeg * (aoaDeg + 2) + 0.28 * flaps + 0.15,
    0,
    type.aero.clMax,
  );
  const cd =
    type.aero.cd0 +
    type.aero.inducedK * cl * cl +
    (gearDown ? 0.021 : 0) +
    0.011 * flaps +
    0.028 * brake;

  const q = 0.5 * rho * tasMs * tasMs;
  const liftN = q * type.wingAreaM2 * cl;
  const dragN = q * type.wingAreaM2 * cd;

  // Rotation and pitch control.
  const pitchRate = 5.5 * authority;
  let targetPitch = clamp(controls.pitchInput * 18, -12, 22);
  let nextPitch = aircraft.pitchDeg;
  let nextRoll = aircraft.rollDeg;

  if (aircraft.phase === 'takeoff-roll') {
    // Automatic rotation at Vr once the takeoff thrust is set.
    if (aircraft.iasKt >= type.vrKt) targetPitch = 13;
    else targetPitch = 0;
  } else if (aircraft.phase === 'rotation') {
    targetPitch = 15;
  } else if (aircraft.phase === 'approach') {
    // Fly the 3° glideslope attitude: the engine speed-hold manages thrust.
    targetPitch = 2.5;
  }

  if (onGround && aircraft.phase !== 'takeoff-roll' && aircraft.phase !== 'rotation') {
    targetPitch = 0;
  }

  nextPitch += clamp(targetPitch - nextPitch, -pitchRate * dt, pitchRate * dt);
  nextRoll += clamp(controls.rollInput * 25 * authority - nextRoll, -8 * authority * dt, 8 * authority * dt);

  // Heading follows bank angle (coordinated turn approximation).
  let nextHeading = aircraft.headingDeg;
  if (!onGround && Math.abs(nextRoll) > 0.5) {
    const bankRad = (nextRoll * Math.PI) / 180;
    const turnRateDeg = ((G * Math.tan(bankRad)) / Math.max(30, tasMs)) * (180 / Math.PI);
    nextHeading = normalizeHeading(nextHeading + turnRateDeg * dt);
  }
  if (!onGround) {
    nextHeading = normalizeHeading(nextHeading + controls.yawInput * 3 * authority * dt);
  }

  // Longitudinal acceleration.
  let accelMs2 = (thrustN - dragN) / mass;
  let onGroundAfter: boolean = onGround;

  if (onGround) {
    const normalN = Math.max(0, weightN - liftN);
    const braking = systems.parkBrake ? 1 : brake;
    const mu = type.aero.mu + braking * 0.45;
    const frictionN = mu * normalN;
    accelMs2 = (thrustN - dragN - frictionN) / mass;
    tasMs = Math.max(0, tasMs + accelMs2 * dt);

    // Lift-off when lift exceeds weight with speed above stall speed.
    if (liftN > weightN * 0.995 && aircraft.iasKt > type.vrKt - 8 && aircraft.pitchDeg > 4) {
      onGroundAfter = false;
    }
  } else {
    // Climb/descent from excess power; flight path follows pitch.
    const excessPower = ((thrustN - dragN) * tasMs) / weightN; // m/s
    const pitchClimb = Math.sin((nextPitch * Math.PI) / 180) * tasMs;
    const glideSlopeVs = -Math.max(2.2, tasMs * Math.tan((3 * Math.PI) / 180));
    const targetVs =
      aircraft.phase === 'approach'
        ? glideSlopeVs
        : clamp(pitchClimb + excessPower * 0.2, -25, 30);
    const currentVsMs = aircraft.verticalSpeedFpm / 196.85;
    const vsMs = currentVsMs + clamp(targetVs - currentVsMs, -2.4 * dt, 2.4 * dt);
    const newAlt = Math.max(0, aircraft.altitudeFt + vsMs * dt * 3.28084);
    aircraft = { ...aircraft, altitudeFt: newAlt, verticalSpeedFpm: vsMs * 196.85 };
    if (newAlt <= 1 && vsMs <= 0) {
      onGroundAfter = true;
    }
    // Speed changes from drag/thrust in the air.
    tasMs = Math.max(20, tasMs + accelMs2 * dt);
  }

  const stallSpeedMs = Math.sqrt((2 * weightN) / (rho * type.wingAreaM2 * type.aero.clMax));
  const stalled = !onGroundAfter && tasMs < stallSpeedMs * 0.95;
  if (stalled) {
    // Simple stall: nose drops and the aircraft sinks.
    nextPitch = Math.max(-15, nextPitch - 20 * dt);
    aircraft = { ...aircraft, verticalSpeedFpm: Math.min(aircraft.verticalSpeedFpm, -2500) };
  }

  const nextIas = clamp(msToKnots(tasMs), 0, type.vmoKt + 40);
  const liftOff = onGround && !onGroundAfter;
  const touchdown = !onGround && onGroundAfter;

  // Ground steering uses nosewheel authority; heading tracks the taxi/takeoff
  // direction until the aircraft is fast enough for rudder authority.
  if (onGroundAfter) {
    nextRoll = 0;
    if (aircraft.phase === 'takeoff-roll' || aircraft.phase === 'rollout') {
      nextHeading = aircraft.headingDeg;
    }
  }

  const updated: SimAircraft = {
    ...aircraft,
    pitchDeg: nextPitch,
    rollDeg: nextRoll,
    headingDeg: nextHeading,
    iasKt: nextIas,
    groundSpeedMs: tasMs,
    motion: onGroundAfter ? 'ground' : 'air',
    verticalSpeedFpm: onGroundAfter ? 0 : aircraft.verticalSpeedFpm,
    systems,
  };

  void headingUnit;

  return { aircraft: updated, onGround: onGroundAfter, touchdown, liftOff, stalled };
}
