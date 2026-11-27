import { describe, expect, it } from 'vitest';
import { densityAltitudeFt, isaTemperatureC, pressureAltitudeFt } from './atmosphere';
import {
  analyseRunway,
  performanceSweep,
  windComponents,
  type PerformanceInput,
} from './runway';
import { getAircraftType } from '../data/aircraft';
import { getAirport } from '../data/airports';
import { weatherFromPreset } from '../simulation/weather';

const wsss = getAirport('WSSS');
const runway = wsss.runways[0];
const a320 = getAircraftType('a320neo');

function baseInput(overrides: Partial<PerformanceInput> = {}): PerformanceInput {
  return {
    aircraft: a320,
    runway,
    weather: weatherFromPreset('standard'),
    weightKg: 70000,
    mode: 'takeoff',
    runwayHeadingDeg: runway.headingDeg,
    slopePercent: 0,
    surfaceCondition: 'dry',
    ...overrides,
  };
}

describe('atmosphere', () => {
  it('computes ISA temperature from altitude', () => {
    expect(isaTemperatureC(0)).toBeCloseTo(15, 3);
    expect(isaTemperatureC(10000)).toBeCloseTo(-4.81, 1);
  });

  it('computes pressure altitude from QNH', () => {
    expect(pressureAltitudeFt(0, 1013.25)).toBeCloseTo(0, 5);
    expect(pressureAltitudeFt(1000, 1000)).toBeGreaterThan(1000);
  });

  it('computes density altitude above pressure altitude on a hot day', () => {
    const pa = pressureAltitudeFt(22, 1013);
    expect(densityAltitudeFt(pa, 35)).toBeGreaterThan(pa);
    expect(densityAltitudeFt(pa, 0)).toBeLessThan(pa);
  });
});

describe('wind components', () => {
  it('resolves a pure headwind', () => {
    const w = windComponents(23, 10, 23);
    expect(w.headwindKt).toBeCloseTo(10, 5);
    expect(w.crosswindKt).toBeCloseTo(0, 5);
  });

  it('resolves a pure crosswind', () => {
    const w = windComponents(113, 20, 23);
    expect(w.headwindKt).toBeCloseTo(0, 5);
    expect(Math.abs(w.crosswindKt)).toBeCloseTo(20, 5);
  });

  it('resolves a tailwind', () => {
    const w = windComponents(203, 12, 23);
    expect(w.headwindKt).toBeCloseTo(-12, 5);
  });
});

describe('runway performance model', () => {
  it('increases takeoff distance with temperature', () => {
    const cool = analyseRunway(baseInput({ weather: { ...weatherFromPreset('cold'), temperatureC: 5 } }));
    const hot = analyseRunway(baseInput({ weather: { ...weatherFromPreset('hot'), temperatureC: 40 } }));
    expect(hot.factoredDistanceM).toBeGreaterThan(cool.factoredDistanceM);
  });

  it('increases takeoff distance with weight', () => {
    const light = analyseRunway(baseInput({ weightKg: 60000 }));
    const heavy = analyseRunway(baseInput({ weightKg: 79000 }));
    expect(heavy.factoredDistanceM).toBeGreaterThan(light.factoredDistanceM);
  });

  it('decreases ground roll with a headwind and increases with a tailwind', () => {
    const calm = analyseRunway(baseInput());
    const head = analyseRunway(baseInput({ weather: { ...weatherFromPreset('headwind'), windDirectionDeg: 23 } }));
    const tail = analyseRunway(baseInput({ weather: { ...weatherFromPreset('tailwind'), windDirectionDeg: 203 } }));
    expect(head.totalDistanceM).toBeLessThan(calm.totalDistanceM);
    expect(tail.totalDistanceM).toBeGreaterThan(calm.totalDistanceM);
  });

  it('penalises a wet or contaminated runway', () => {
    const dry = analyseRunway(baseInput());
    const wet = analyseRunway(baseInput({ surfaceCondition: 'wet', weather: { ...weatherFromPreset('wet') } }));
    const contaminated = analyseRunway(baseInput({ surfaceCondition: 'contaminated', weather: { ...weatherFromPreset('contaminated') } }));
    expect(wet.totalDistanceM).toBeGreaterThan(dry.totalDistanceM);
    expect(contaminated.totalDistanceM).toBeGreaterThan(wet.totalDistanceM);
  });

  it('flags a crosswind above the guidance value', () => {
    const result = analyseRunway(
      baseInput({ weather: { ...weatherFromPreset('crosswind'), windSpeedKt: 40, windDirectionDeg: 113 } }),
    );
    expect(result.warnings.some((w) => w.toLowerCase().includes('crosswind'))).toBe(true);
  });

  it('reports a utilisation percentage against the available runway', () => {
    const result = analyseRunway(baseInput());
    expect(result.utilizationPct).toBeCloseTo((result.factoredDistanceM / runway.lengthM) * 100, 5);
    expect(result.availableM).toBe(runway.lengthM);
  });

  it('produces monotonic sweeps for charting', () => {
    const sweep = performanceSweep(baseInput(), 'temperature', -10, 45, 10);
    expect(sweep).toHaveLength(11);
    expect(sweep[10].factored).toBeGreaterThan(sweep[0].factored);
  });

  it('keeps landing distance below takeoff distance for the same weight', () => {
    const to = analyseRunway(baseInput({ weightKg: 66000 }));
    const ldg = analyseRunway(baseInput({ weightKg: 66000, mode: 'landing' }));
    expect(ldg.totalDistanceM).toBeLessThan(to.totalDistanceM);
  });
});
