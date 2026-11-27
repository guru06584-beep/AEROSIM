import type { EnvironmentPreset, WeatherState } from '../types';

/** Shared weather engine presets. Every module reads the same WeatherState. */
export const WEATHER_PRESETS: EnvironmentPreset[] = [
  {
    id: 'standard',
    name: 'Standard day',
    description: 'ISA sea-level conditions, calm wind, 10 km visibility.',
    weather: {
      temperatureC: 15,
      qnhHpa: 1013,
      windDirectionDeg: 0,
      windSpeedKt: 0,
      visibilityM: 10000,
      precipitation: 'none',
      cloudBaseFt: 5000,
    },
  },
  {
    id: 'hot',
    name: 'Hot weather',
    description: 'ISA +20°C — density altitude penalty for performance work.',
    weather: {
      temperatureC: 35,
      qnhHpa: 1006,
      windDirectionDeg: 150,
      windSpeedKt: 8,
      visibilityM: 8000,
      precipitation: 'none',
      cloudBaseFt: 4500,
    },
  },
  {
    id: 'cold',
    name: 'Cold weather',
    description: '−10°C, high pressure — better performance, icing awareness.',
    weather: {
      temperatureC: -10,
      qnhHpa: 1028,
      windDirectionDeg: 20,
      windSpeedKt: 5,
      visibilityM: 12000,
      precipitation: 'none',
      cloudBaseFt: 3000,
    },
  },
  {
    id: 'headwind',
    name: 'Headwind',
    description: '18 kt wind aligned with the runway in use.',
    weather: {
      temperatureC: 18,
      qnhHpa: 1015,
      windDirectionDeg: 0,
      windSpeedKt: 18,
      visibilityM: 10000,
      precipitation: 'none',
      cloudBaseFt: 4000,
    },
  },
  {
    id: 'tailwind',
    name: 'Tailwind',
    description: '10 kt tailwind component — degraded takeoff and landing performance.',
    weather: {
      temperatureC: 24,
      qnhHpa: 1010,
      windDirectionDeg: 180,
      windSpeedKt: 10,
      visibilityM: 10000,
      precipitation: 'none',
      cloudBaseFt: 5000,
    },
  },
  {
    id: 'crosswind',
    name: 'Crosswind',
    description: '25 kt crosswind — handling and crosswind guidance check.',
    weather: {
      temperatureC: 20,
      qnhHpa: 1012,
      windDirectionDeg: 90,
      windSpeedKt: 25,
      visibilityM: 10000,
      precipitation: 'none',
      cloudBaseFt: 3500,
    },
  },
  {
    id: 'wet',
    name: 'Wet runway',
    description: 'Rain, 6 km visibility, wet surface corrections applied.',
    weather: {
      temperatureC: 17,
      qnhHpa: 1008,
      windDirectionDeg: 230,
      windSpeedKt: 12,
      visibilityM: 6000,
      precipitation: 'rain',
      cloudBaseFt: 1200,
    },
  },
  {
    id: 'contaminated',
    name: 'Contaminated runway',
    description: 'Heavy rain, standing water — contaminated surface corrections.',
    weather: {
      temperatureC: 12,
      qnhHpa: 1000,
      windDirectionDeg: 200,
      windSpeedKt: 20,
      visibilityM: 2500,
      precipitation: 'thunderstorm',
      cloudBaseFt: 800,
    },
  },
];

export function conditionsFromPrecipitation(
  precipitation: WeatherState['precipitation'],
): WeatherState['runwayCondition'] {
  if (precipitation === 'none') return 'dry';
  if (precipitation === 'snow' || precipitation === 'thunderstorm') return 'contaminated';
  return 'wet';
}

export function weatherFromPreset(id: string): WeatherState {
  const preset = WEATHER_PRESETS.find((p) => p.id === id) ?? WEATHER_PRESETS[0];
  return {
    ...preset.weather,
    runwayCondition: conditionsFromPrecipitation(preset.weather.precipitation),
    preset: preset.id,
  };
}

export const DEFAULT_WEATHER: WeatherState = weatherFromPreset('standard');

export function describeWeather(w: WeatherState): string {
  const wind = `${w.windSpeedKt.toString().padStart(2, '0')} kt from ${w.windDirectionDeg.toString().padStart(3, '0')}°`;
  return `${w.temperatureC.toFixed(0)}°C · QNH ${w.qnhHpa} · ${wind} · ${(w.visibilityM / 1000).toFixed(1)} km`;
}

export function flightCategory(w: WeatherState): 'VMC' | 'MVMC' | 'IMC' {
  if (w.visibilityM >= 8000) return 'VMC';
  if (w.visibilityM >= 5000) return 'MVMC';
  return 'IMC';
}
