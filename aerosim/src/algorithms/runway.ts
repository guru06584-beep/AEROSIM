import type { AircraftType, Runway, WeatherState } from '../types';
import {
  densityAltitudeFt,
  isaDeviationC,
  pressureAltitudeFt,
} from './atmosphere';
import { clamp } from './geometry';

/**
 * Runway performance model — RunwayIQ.
 *
 * The model is a documented simplification of takeoff/landing distance
 * sensitivity. It is deterministic and physically reasonable, but it is NOT
 * certified aircraft performance data and must never be used operationally.
 *
 * Takeoff:
 *   GR = GR_ref · (W / MTOW)^2.6
 *        · (1 + 0.030 · DA_1000ft)
 *        · (1 + 0.10 · upslope%)
 *        · k_surface
 *        · ((Vr − HW) / Vr)^2
 *   TOD = GR + 0.22 · GR_ref · weight/density correction (airborne segment)
 *
 * Landing:
 *   GR = GR_ref · (W / MLW)^2.2
 *        · (1 + 0.024 · DA_1000ft)
 *        · (1 + 0.06 · downslope%)
 *        · k_surface
 *        · ((Vref − HW) / Vref)^2
 *   LD = 1.15 · (GR + airborne allowance)  (factored landing distance)
 */

export interface WindComponents {
  headwindKt: number;
  crosswindKt: number;
  /** |wind − runway|, degrees, normalised to 0…180. */
  angleDeg: number;
}

export function windComponents(
  windDirectionDeg: number,
  windSpeedKt: number,
  runwayHeadingDeg: number,
): WindComponents {
  const diff = ((windDirectionDeg - runwayHeadingDeg + 540) % 360) - 180;
  const rad = (diff * Math.PI) / 180;
  return {
    headwindKt: windSpeedKt * Math.cos(rad),
    crosswindKt: windSpeedKt * Math.sin(rad),
    angleDeg: Math.abs(diff),
  };
}

export type AnalysisMode = 'takeoff' | 'landing';

export interface PerformanceInput {
  aircraft: AircraftType;
  runway: Runway;
  weather: WeatherState;
  /** kg */
  weightKg: number;
  mode: AnalysisMode;
  /** Degrees true. */
  runwayHeadingDeg: number;
  /** Percent, positive = uphill in the direction of travel. */
  slopePercent: number;
  surfaceCondition: WeatherState['runwayCondition'];
  /** 0…1 — assumed fraction of maximum thrust used. */
  thrustSetting?: number;
  flapSetting?: number;
  braking?: 'low' | 'medium' | 'high';
}

export interface PerformanceBreakdown {
  label: string;
  factor: number;
  note: string;
}

export interface PerformanceResult {
  mode: AnalysisMode;
  pressureAltitudeFt: number;
  densityAltitudeFt: number;
  isaDeviationC: number;
  headwindKt: number;
  tailwindKt: number;
  crosswindKt: number;
  windAngleDeg: number;
  groundRollM: number;
  airborneDistanceM: number;
  totalDistanceM: number;
  factoredDistanceM: number;
  availableM: number;
  marginM: number;
  utilizationPct: number;
  vSpeeds: { vr?: number; vref?: number; vapp?: number };
  breakdown: PerformanceBreakdown[];
  warnings: string[];
  surfaceMultiplier: number;
  crosswindGuidanceKt: number;
}

const SURFACE_FACTORS: Record<WeatherState['runwayCondition'], { to: number; ldg: number }> = {
  dry: { to: 1.0, ldg: 1.0 },
  wet: { to: 1.14, ldg: 1.32 },
  contaminated: { to: 1.45, ldg: 1.68 },
};

export const CROSSWIND_GUIDANCE_KT = {
  narrowbody: 33,
  widebody: 30,
  heavy: 28,
} as const;

export function analyseRunway(input: PerformanceInput): PerformanceResult {
  const { aircraft, runway, weather, mode } = input;
  const pa = pressureAltitudeFt(runway.elevationFt, weather.qnhHpa);
  const da = densityAltitudeFt(pa, weather.temperatureC);
  const isaDev = isaDeviationC(weather.temperatureC, pa);
  const wind = windComponents(weather.windDirectionDeg, weather.windSpeedKt, input.runwayHeadingDeg);
  const surface = SURFACE_FACTORS[input.surfaceCondition];
  const weightRatioBase = mode === 'takeoff' ? aircraft.mtowKg : aircraft.mlwKg;
  const weightRatio = clamp(input.weightKg / weightRatioBase, 0.4, 1.25);
  const weightExponent = mode === 'takeoff' ? 2.6 : 2.2;
  const weightFactor = Math.pow(weightRatio, weightExponent);
  const daFactor = 1 + (mode === 'takeoff' ? 0.03 : 0.024) * (da / 1000);
  const slope =
    mode === 'takeoff'
      ? 1 + 0.1 * Math.max(-0.02, Math.min(0.02, input.slopePercent / 100)) * 100
      : 1 + 0.06 * Math.max(-0.02, Math.min(0.02, input.slopePercent / 100)) * -100;
  const surfaceFactor = mode === 'takeoff' ? surface.to : surface.ldg;
  const referenceSpeed =
    mode === 'takeoff' ? aircraft.vrKt : (input.flapSetting ?? 3) >= 3 ? aircraft.vrefKt : aircraft.vappKt;
  const speedAdjusted = Math.max(0.35, (referenceSpeed - wind.headwindKt) / referenceSpeed);
  const windFactor = speedAdjusted * speedAdjusted;
  const thrustFactor = input.thrustSetting ? clamp(1 / (0.55 + 0.45 * input.thrustSetting), 0.85, 1.35) : 1;
  const brakingFactor =
    mode === 'landing'
      ? input.braking === 'high'
        ? 0.88
        : input.braking === 'low'
          ? 1.18
          : 1.0
      : 1.0;

  const refGroundRoll =
    mode === 'takeoff' ? aircraft.perf.refTakeoffGroundRollM : aircraft.perf.refLandingGroundRollM;

  const groundRollM =
    refGroundRoll *
    weightFactor *
    daFactor *
    slope *
    surfaceFactor *
    windFactor *
    thrustFactor *
    brakingFactor;

  const airborneDistanceM = mode === 'takeoff' ? refGroundRoll * 0.22 * daFactor * weightFactor : 0;
  const totalRaw = groundRollM + airborneDistanceM;
  const factoredDistanceM = mode === 'takeoff' ? totalRaw * 1.15 : totalRaw * (input.surfaceCondition === 'dry' ? 1.15 : 1.25);

  const breakdown: PerformanceBreakdown[] = [
    {
      label: 'Reference distance',
      factor: refGroundRoll,
      note: `${mode === 'takeoff' ? 'Takeoff' : 'Landing'} ground roll at reference mass, ISA, sea level, dry, calm wind (illustrative basis).`,
    },
    { label: 'Weight', factor: weightFactor, note: `(W / ${mode === 'takeoff' ? 'MTOW' : 'MLW'})^${weightExponent}` },
    { label: 'Density altitude', factor: daFactor, note: `${mode === 'takeoff' ? '3.0' : '2.4'}% per 1,000 ft DA` },
    { label: 'Slope', factor: slope, note: `${input.slopePercent >= 0 ? 'Uphill' : 'Downhill'} ${Math.abs(input.slopePercent).toFixed(1)}%` },
    { label: 'Surface', factor: surfaceFactor, note: `${input.surfaceCondition} runway` },
    { label: 'Wind', factor: windFactor, note: `${wind.headwindKt >= 0 ? 'Headwind' : 'Tailwind'} ${Math.abs(wind.headwindKt).toFixed(0)} kt` },
  ];
  if (mode === 'takeoff' && input.thrustSetting && input.thrustSetting < 1) {
    breakdown.push({ label: 'Thrust setting', factor: thrustFactor, note: `Assumed ${(input.thrustSetting * 100).toFixed(0)}% rated thrust` });
  }
  if (mode === 'landing' && brakingFactor !== 1) {
    breakdown.push({ label: 'Braking', factor: brakingFactor, note: `Manual braking: ${input.braking}` });
  }

  const availableM = runway.lengthM;
  const marginM = availableM - factoredDistanceM;
  const utilizationPct = (factoredDistanceM / availableM) * 100;

  const warnings: string[] = [];
  if (utilizationPct > 100) warnings.push('Factored distance exceeds the available runway length.');
  else if (utilizationPct > 85) warnings.push('Runway margin below 15% — operationally marginal.');
  if (wind.headwindKt < 0) warnings.push(`Tailwind ${Math.abs(wind.headwindKt).toFixed(0)} kt — performance degraded.`);
  if (Math.abs(wind.crosswindKt) > CROSSWIND_GUIDANCE_KT[aircraft.category]) {
    warnings.push(
      `Crosswind ${Math.abs(wind.crosswindKt).toFixed(0)} kt exceeds the ${CROSSWIND_GUIDANCE_KT[aircraft.category]} kt illustrative guidance for this category.`,
    );
  }
  if (input.surfaceCondition !== 'dry') warnings.push(`${input.surfaceCondition} runway — surface correction applied.`);
  if (isaDev > 15) warnings.push(`ISA +${isaDev.toFixed(1)}°C — significant density-altitude penalty.`);

  return {
    mode,
    pressureAltitudeFt: pa,
    densityAltitudeFt: da,
    isaDeviationC: isaDev,
    headwindKt: wind.headwindKt,
    tailwindKt: Math.max(0, -wind.headwindKt),
    crosswindKt: wind.crosswindKt,
    windAngleDeg: wind.angleDeg,
    groundRollM,
    airborneDistanceM,
    totalDistanceM: totalRaw,
    factoredDistanceM,
    availableM,
    marginM,
    utilizationPct,
    vSpeeds:
      mode === 'takeoff'
        ? { vr: aircraft.vrKt }
        : { vref: aircraft.vrefKt, vapp: aircraft.vappKt },
    breakdown,
    warnings,
    surfaceMultiplier: surfaceFactor,
    crosswindGuidanceKt: CROSSWIND_GUIDANCE_KT[aircraft.category],
  };
}

/** Curve helper for RunwayIQ charts: vary one input and re-run the model. */
export function performanceSweep(
  base: PerformanceInput,
  vary: 'temperature' | 'weight' | 'wind' | 'runwayLength',
  from: number,
  to: number,
  steps: number,
): { x: number; total: number; factored: number }[] {
  const out: { x: number; total: number; factored: number }[] = [];
  const n = Math.max(1, steps);
  for (let i = 0; i <= n; i++) {
    const x = from + ((to - from) * i) / n;
    const input: PerformanceInput = {
      ...base,
      aircraft: { ...base.aircraft, perf: { ...base.aircraft.perf } },
      runway: { ...base.runway },
      weather: { ...base.weather },
    };
    switch (vary) {
      case 'temperature':
        input.weather.temperatureC = x;
        break;
      case 'weight':
        input.weightKg = x;
        break;
      case 'wind':
        input.weather.windSpeedKt = Math.abs(x);
        // Positive x = headwind, negative = tailwind.
        input.weather.windDirectionDeg = x >= 0
          ? input.runwayHeadingDeg
          : (input.runwayHeadingDeg + 180) % 360;
        break;
      case 'runwayLength':
        input.runway.lengthM = x;
        break;
    }
    const result = analyseRunway(input);
    out.push({
      x: Math.round(x * 10) / 10,
      total: Math.round(result.totalDistanceM),
      factored: Math.round(result.factoredDistanceM),
    });
  }
  return out;
}
