/**
 * Atmosphere and altimetry.
 *
 * International Standard Atmosphere approximations used consistently by
 * RunwayIQ and FlightDeck Challenge. These are textbook engineering
 * approximations, not certification-grade altimetry.
 */

export const ISA_SEA_LEVEL_TEMP_C = 15;
export const ISA_LAPSE_C_PER_FT = 0.0019812;
export const ISA_SEA_LEVEL_PRESSURE_HPA = 1013.25;
/** Feet of altitude change per hPa of pressure error (low-altitude approximation). */
export const FEET_PER_HPA = 30;
/** Feet of density-altitude change per °C of ISA deviation. */
export const FEET_PER_ISA_DEVIATION = 120;

export function isaTemperatureC(altitudeFt: number): number {
  return ISA_SEA_LEVEL_TEMP_C - ISA_LAPSE_C_PER_FT * altitudeFt;
}

/** h ≈ elevation + 30 · (1013.25 − QNH) */
export function pressureAltitudeFt(elevationFt: number, qnhHpa: number): number {
  return elevationFt + FEET_PER_HPA * (ISA_SEA_LEVEL_PRESSURE_HPA - qnhHpa);
}

/** DA ≈ PA + 120 · (OAT − ISA temperature at PA) */
export function densityAltitudeFt(pressureAltFt: number, oatC: number): number {
  return pressureAltFt + FEET_PER_ISA_DEVIATION * (oatC - isaTemperatureC(pressureAltFt));
}

export function isaDeviationC(oatC: number, pressureAltFt: number): number {
  return oatC - isaTemperatureC(pressureAltFt);
}

/** Pressure in Pa at a pressure altitude, standard atmosphere. */
export function pressurePa(pressureAltFt: number): number {
  const h = Math.max(-1000, pressureAltFt);
  return 101325 * Math.pow(1 - 6.8755856e-6 * h, 5.2558797);
}

/** Air density kg/m³ from pressure altitude and outside air temperature. */
export function airDensityKgM3(pressureAltFt: number, oatC: number): number {
  const tKelvin = Math.max(180, oatC + 273.15);
  return pressurePa(pressureAltFt) / (287.05287 * tKelvin);
}

export function speedOfSoundKt(temperatureC: number): number {
  return Math.sqrt(1.4 * 287.05287 * (temperatureC + 273.15)) * 1.94384;
}

export function tempKtoC(k: number): number {
  return k - 273.15;
}

export function knotsToMs(kt: number): number {
  return kt * 0.514444;
}

export function msToKnots(ms: number): number {
  return ms / 0.514444;
}

export function feetToMeters(ft: number): number {
  return ft * 0.3048;
}

export function metersToFeet(m: number): number {
  return m / 0.3048;
}
