import type { Airport, AircraftType, SimAircraft, WeatherState } from '../types';
import type { World as WorldType } from '../simulation/engine';
import { analyseRunway } from '../algorithms/runway';
import { formatSimTime } from '../simulation/clock';

export interface ReportInput {
  title: string;
  airport: Airport;
  world: WorldType;
  aircraft: SimAircraft | null;
  type: AircraftType | null;
  weather: WeatherState;
  runwayId: string | null;
  designator: string | null;
  notes?: string[];
}

/**
 * Build and open a print-ready report. The browser's print dialog provides
 * "Save as PDF", which keeps the feature dependency-free and offline.
 */
export function openReport(input: ReportInput): void {
  const { airport, world, aircraft, type, weather, runwayId, designator } = input;
  const runway = airport.runways.find((r) => r.id === runwayId) ?? airport.runways[0];
  const heading = designator === runway.designator ? runway.headingDeg : (runway.headingDeg + 180) % 360;

  const performance = type
    ? analyseRunway({
        aircraft: type,
        runway,
        weather,
        weightKg: type.mtowKg * 0.9,
        mode: 'takeoff',
        runwayHeadingDeg: heading,
        slopePercent: runway.slopePercent,
        surfaceCondition: weather.runwayCondition,
      })
    : null;

  const events = world.events
    .slice(-40)
    .map(
      (e) =>
        `<tr><td>${formatSimTime(e.t)}</td><td>${e.severity}</td><td>${escapeHtml(
          e.callsign ?? '—',
        )}</td><td>${escapeHtml(e.message)}</td></tr>`,
    )
    .join('');

  const route = aircraft?.route
    ? `<p>${aircraft.route.edgeIds.length} segments · ${(aircraft.route.totalLengthM / 1000).toFixed(2)} km ·
        target ${escapeHtml(aircraft.targetLabel ?? '—')} · ${escapeHtml(aircraft.route.reason)}</p>`
    : '<p>No active taxi route.</p>';

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(input.title)}</title>
<style>
  body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; color:#0b1220; margin: 32px; font-size: 12px; }
  h1 { font-size: 20px; margin: 0 0 4px; letter-spacing: 0.02em; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.12em; margin: 24px 0 8px; border-bottom: 1px solid #c8d3e0; padding-bottom: 4px; }
  .muted { color: #5b6b80; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid #e2e8f0; font-size: 11px; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 600; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; }
  .kv { display: flex; justify-content: space-between; border-bottom: 1px solid #eef2f7; padding: 3px 0; }
  .kv span:first-child { color:#5b6b80; }
  .note { font-size: 10px; color:#7a6a3a; border:1px solid #e7d9a8; background:#fdf8e6; padding:8px; margin-top:16px; }
  @media print { body { margin: 12mm; } }
</style></head>
<body>
  <h1>${escapeHtml(input.title)}</h1>
  <div class="muted">${escapeHtml(airport.icao)} · ${escapeHtml(airport.name)} · generated at simulation time ${formatSimTime(world.clock.time)}</div>

  <h2>Airport</h2>
  <div class="grid">
    <div class="kv"><span>ICAO / IATA</span><span>${airport.icao} / ${airport.iata}</span></div>
    <div class="kv"><span>Elevation</span><span>${airport.elevationFt} ft</span></div>
    <div class="kv"><span>Runways</span><span>${airport.runways.length}</span></div>
    <div class="kv"><span>Stands</span><span>${airport.stands.length}</span></div>
    <div class="kv"><span>Coordinates</span><span>${airport.lat.toFixed(4)}, ${airport.lon.toFixed(4)}</span></div>
    <div class="kv"><span>Taxiway segments</span><span>${airport.taxiEdges.length}</span></div>
  </div>

  <h2>Aircraft</h2>
  ${
    type
      ? `<div class="grid">
    <div class="kv"><span>Type</span><span>${escapeHtml(type.manufacturer)} ${escapeHtml(type.model)} (${type.icaoType})</span></div>
    <div class="kv"><span>Callsign</span><span>${escapeHtml(aircraft?.callsign ?? '—')}</span></div>
    <div class="kv"><span>MTOW / MLW</span><span>${type.mtowKg.toLocaleString()} / ${type.mlwKg.toLocaleString()} kg</span></div>
    <div class="kv"><span>Wingspan / wing area</span><span>${type.wingspanM} m / ${type.wingAreaM2} m²</span></div>
    <div class="kv"><span>Engines</span><span>${type.engines.count} × ${escapeHtml(type.engines.model)}</span></div>
    <div class="kv"><span>Current state</span><span>${aircraft ? `${aircraft.phase} · ${Math.round(aircraft.iasKt)} kt · ${Math.round(aircraft.altitudeFt)} ft` : '—'}</span></div>
  </div>`
      : '<p>No aircraft selected.</p>'
  }

  <h2>Conditions and runway analysis</h2>
  <div class="grid">
    <div class="kv"><span>Temperature</span><span>${weather.temperatureC} °C</span></div>
    <div class="kv"><span>QNH</span><span>${weather.qnhHpa} hPa</span></div>
    <div class="kv"><span>Wind</span><span>${weather.windDirectionDeg}° / ${weather.windSpeedKt} kt</span></div>
    <div class="kv"><span>Visibility</span><span>${(weather.visibilityM / 1000).toFixed(1)} km</span></div>
    <div class="kv"><span>Runway</span><span>${runway.designator}/${runway.reciprocal} · ${runway.lengthM} m</span></div>
    <div class="kv"><span>Operating direction</span><span>${designator ?? runway.designator}</span></div>
    ${
      performance
        ? `<div class="kv"><span>Headwind / crosswind</span><span>${performance.headwindKt.toFixed(0)} / ${Math.abs(
            performance.crosswindKt,
          ).toFixed(0)} kt</span></div>
    <div class="kv"><span>Density altitude</span><span>${Math.round(performance.densityAltitudeFt).toLocaleString()} ft</span></div>
    <div class="kv"><span>Estimated takeoff distance</span><span>${Math.round(
      performance.factoredDistanceM,
    ).toLocaleString()} m (factored)</span></div>
    <div class="kv"><span>Available runway</span><span>${performance.availableM.toLocaleString()} m</span></div>`
        : ''
    }
  </div>
  ${
    performance && performance.warnings.length
      ? `<ul>${performance.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>`
      : ''
  }

  <h2>Taxi route</h2>
  ${route}

  <h2>Operational events</h2>
  <table><thead><tr><th>Time</th><th>Severity</th><th>Aircraft</th><th>Event</th></tr></thead>
  <tbody>${events || '<tr><td colspan="4">No events recorded.</td></tr>'}</tbody></table>

  <h2>Simulation results</h2>
  <div class="grid">
    <div class="kv"><span>Flights spawned</span><span>${world.stats.flightsSpawned}</span></div>
    <div class="kv"><span>Takeoffs / landings</span><span>${world.stats.takeoffs} / ${world.stats.landings}</span></div>
    <div class="kv"><span>Average taxi time</span><span>${
      world.stats.taxiSamples > 0 ? (world.stats.totalTaxiTimeSec / world.stats.taxiSamples / 60).toFixed(1) : '0.0'
    } min</span></div>
    <div class="kv"><span>Conflicts detected</span><span>${world.stats.conflictsDetected}</span></div>
    <div class="kv"><span>Simulation time</span><span>${formatSimTime(world.clock.time)}</span></div>
    <div class="kv"><span>Scenario score</span><span>${
      world.scenario ? `${world.scenario.score}/100 (${world.scenario.grade})` : '—'
    }</span></div>
  </div>

  <div class="note">
    AEROSIM is an educational simulation. Runway performance figures are simplified engineering estimates and are
    not certified aircraft performance data. Airport taxiway and apron geometry is illustrative where noted.
    ${input.notes?.length ? escapeHtml(input.notes.join(' ')) : ''}
  </div>
</body></html>`;

  const win = window.open('', '_blank', 'width=980,height=760');
  if (!win) return;
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 350);
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

