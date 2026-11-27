import { useSimStore } from '../store/useSimStore';
import { WEATHER_PRESETS, describeWeather } from '../simulation/weather';
import { getAirport } from '../data/airports';
import { Badge, DataRow, NumberField, Panel, SelectField, SliderField, Stat } from '../components/ui';
import { FIXED_DT, formatSimTime } from '../simulation/clock';
import { downloadJson } from '../services/reports';

const PREP_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'rain', label: 'Rain' },
  { value: 'snow', label: 'Snow' },
  { value: 'thunderstorm', label: 'Thunderstorm' },
] as const;

export default function Settings() {
  const world = useSimStore((s) => s.world);
  const setWeather = useSimStore((s) => s.setWeather);
  const applyWeatherPreset = useSimStore((s) => s.applyWeatherPreset);
  const setSpeed = useSimStore((s) => s.setSpeed);
  const setPaused = useSimStore((s) => s.setPaused);
  const resetSimulation = useSimStore((s) => s.resetSimulation);
  const reports = useSimStore((s) => s.reports);
  const clearReports = useSimStore((s) => s.clearReports);
  const clearFailures = useSimStore((s) => s.clearFailures);
  const airport = getAirport(world.airportId);

  return (
    <div className="space-y-3">
      <div>
        <div className="kicker">Simulation Settings</div>
        <h1 className="mt-1 text-lg font-semibold tracking-tight text-white">Environment, clock and data</h1>
        <p className="text-[11px] text-slate-500">
          Weather written here is the single source of truth for every module.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Panel title="Shared weather engine" subtitle={describeWeather(world.weather)}>
          <div className="space-y-2">
            <SelectField
              label="Preset"
              value={world.weather.preset as string}
              options={[
                { value: 'custom', label: 'Custom' },
                ...WEATHER_PRESETS.map((p) => ({ value: p.id, label: p.name })),
              ]}
              onChange={(value) => {
                if (value !== 'custom') applyWeatherPreset(value);
              }}
            />
            <NumberField
              label="Temperature"
              value={world.weather.temperatureC}
              min={-40}
              max={55}
              unit="°C"
              onChange={(v) => setWeather({ temperatureC: v })}
            />
            <NumberField
              label="QNH"
              value={world.weather.qnhHpa}
              min={950}
              max={1050}
              unit="hPa"
              onChange={(v) => setWeather({ qnhHpa: v })}
            />
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label="Wind direction"
                value={world.weather.windDirectionDeg}
                min={0}
                max={359}
                step={10}
                unit="°"
                onChange={(v) => setWeather({ windDirectionDeg: v })}
              />
              <NumberField
                label="Wind speed"
                value={world.weather.windSpeedKt}
                min={0}
                max={70}
                unit="kt"
                onChange={(v) => setWeather({ windSpeedKt: v })}
              />
            </div>
            <NumberField
              label="Visibility"
              value={world.weather.visibilityM}
              min={200}
              max={20000}
              step={100}
              unit="m"
              onChange={(v) => setWeather({ visibilityM: v })}
            />
            <NumberField
              label="Cloud base"
              value={world.weather.cloudBaseFt}
              min={100}
              max={20000}
              step={100}
              unit="ft"
              onChange={(v) => setWeather({ cloudBaseFt: v })}
            />
            <SelectField
              label="Precipitation"
              value={world.weather.precipitation}
              options={PREP_OPTIONS.map((p) => ({ value: p.value, label: p.label }))}
              onChange={(value) => {
                const runwayCondition =
                  value === 'none' ? 'dry' : value === 'rain' ? 'wet' : 'contaminated';
                setWeather({ precipitation: value, runwayCondition });
              }}
            />
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Badge tone={world.weather.runwayCondition === 'dry' ? 'green' : 'amber'}>
                Runway {world.weather.runwayCondition}
              </Badge>
              <Badge tone="cyan">ISA {(world.weather.temperatureC - (15 - 0.0019812 * airport.elevationFt)).toFixed(1)}°</Badge>
            </div>
          </div>
        </Panel>

        <Panel title="Simulation clock" subtitle="Fixed timestep, deterministic">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Sim time" value={formatSimTime(world.clock.time)} size="sm" tone="cyan" />
            <Stat label="Tick" value={world.clock.tick} size="sm" />
            <Stat label="Timestep" value={`${FIXED_DT * 1000}`} unit="ms" size="sm" />
            <Stat label="State" value={world.clock.paused ? 'Paused' : 'Running'} size="sm" tone={world.clock.paused ? 'amber' : 'green'} />
          </div>
          <div className="mt-3">
            <SliderField
              label="Simulation speed"
              value={world.clock.speed}
              min={0.5}
              max={10}
              step={0.5}
              format={(v) => `${v}×`}
              onChange={(v) => setSpeed(v)}
            />
            <div className="mt-2 grid grid-cols-5 gap-1">
              {[0.5, 1, 2, 5, 10].map((s) => (
                <button key={s} className={`btn btn-sm ${world.clock.speed === s ? 'btn-primary' : ''}`} onClick={() => setSpeed(s)}>
                  {s}×
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 flex gap-1.5">
            <button className="btn btn-sm flex-1" onClick={() => setPaused(!world.clock.paused)}>
              {world.clock.paused ? 'Resume' : 'Pause'}
            </button>
            <button className="btn btn-sm btn-danger flex-1" onClick={resetSimulation}>
              Reset simulation
            </button>
          </div>
          <div className="mt-3">
            <DataRow label="Physics" value="Point-mass aero model" />
            <DataRow label="Movement" value="Graph-constrained taxi" />
            <DataRow label="Traffic" value="Segment reservation" />
            <DataRow label="Determinism" value="Fixed 100 ms steps" />
          </div>
        </Panel>

        <Panel title="Aircraft in simulation" subtitle={`${world.aircraft.length} aircraft`}>
          {world.aircraft.length === 0 ? (
            <p className="text-[11px] text-slate-500">No aircraft loaded.</p>
          ) : (
            <div className="max-h-[330px] space-y-1.5 overflow-y-auto pr-1">
              {world.aircraft.map((a) => (
                <div key={a.id} className="rounded border border-panel-edge bg-navy-900/60 p-2">
                  <div className="flex items-center justify-between">
                    <span className="mono text-[11px] font-semibold text-slate-100">{a.callsign}</span>
                    <Badge tone={a.phase === 'emergency' ? 'red' : 'cyan'}>{a.phase}</Badge>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>{a.typeId}</span>
                    <span>{a.systems.failures.length} failure(s)</span>
                  </div>
                  {a.systems.failures.length > 0 && (
                    <button className="btn btn-sm mt-1 w-full" onClick={() => clearFailures(a.id)}>
                      Clear failures
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Panel title="Data & persistence" subtitle="All local to this browser">
          <DataRow label="Scenarios" value="localStorage" />
          <DataRow label="Schedules" value="localStorage" />
          <DataRow label="Reports" value={`${reports.length} in session`} />
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button
              className="btn btn-sm"
              onClick={() =>
                downloadJson('aerosim-state.json', {
                  airport: world.airportId,
                  weather: world.weather,
                  aircraft: world.aircraft,
                  events: world.events,
                  stats: world.stats,
                  reports,
                })
              }
            >
              Export state
            </button>
            <button className="btn btn-sm" onClick={clearReports} disabled={reports.length === 0}>
              Clear reports
            </button>
          </div>
        </Panel>

        <Panel title="Verification" subtitle="Search engine site verification">
          <p className="text-[10.5px] leading-relaxed text-slate-400">
            The Google site verification file is served from the site root at{' '}
            <span className="mono text-avia-cyan">/google74b50bbf2eeb15de.html</span> with the exact required content,
            so Google Search Console can verify the site by HTML file upload.
          </p>
          <div className="mt-2 rounded border border-panel-edge bg-navy-900 p-2">
            <div className="kicker mb-1">File content</div>
            <code className="mono text-[10px] text-slate-300">
              google-site-verification: google74b50bbf2eeb15de.html
            </code>
          </div>
          <div className="mt-2 flex gap-1.5">
            <a className="btn btn-sm flex-1" href="/google74b50bbf2eeb15de.html" target="_blank" rel="noreferrer">
              Open verification file
            </a>
          </div>
        </Panel>

        <Panel title="About AEROSIM">
          <p className="text-[10.5px] leading-relaxed text-slate-400">
            AEROSIM is an integrated airport digital twin, ground movement, flight deck and runway performance
            simulation. Airport Explorer supplies geometry, TaxiSim moves aircraft across it, RunwayIQ computes
            performance on its runways, and FlightDeck Challenge flies the same aircraft records.
          </p>
          <div className="mt-2">
            <DataRow label="Modules" value="4 integrated" />
            <DataRow label="Airports" value="8" />
            <DataRow label="Aircraft types" value="9" />
            <DataRow label="AI / ML" value="None" tone="green" />
          </div>
          <p className="mt-2 text-[9.5px] leading-relaxed text-slate-600">
            Educational simulation only. Not certified for flight training, dispatch or air traffic control.
          </p>
        </Panel>
      </div>
    </div>
  );
}
