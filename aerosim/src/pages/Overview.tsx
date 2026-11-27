import { useSimStore } from '../store/useSimStore';
import { deriveAirportStatus } from '../simulation/engine';
import { getAirport } from '../data/airports';
import { getAircraftType } from '../data/aircraft';
import { AirportMap } from '../components/AirportMap';
import { Badge, DataRow, EmptyState, Panel, ProgressBar, SectionTitle, Stat } from '../components/ui';
import { formatSimTime } from '../simulation/clock';
import { describeWeather } from '../simulation/weather';

const PHASE_TONE: Record<string, 'cyan' | 'green' | 'amber' | 'red' | 'neutral' | 'blue'> = {
  parked: 'neutral',
  taxi: 'cyan',
  'taxi-out': 'cyan',
  'taxi-in': 'cyan',
  holding: 'amber',
  lineup: 'amber',
  'takeoff-roll': 'red',
  climb: 'green',
  cruise: 'green',
  descent: 'green',
  approach: 'blue',
  landing: 'blue',
  rollout: 'amber',
  arrived: 'neutral',
  emergency: 'red',
};

export default function Overview() {
  const world = useSimStore((s) => s.world);
  const setModule = useSimStore((s) => s.setModule);
  const selectAircraft = useSimStore((s) => s.selectAircraft);
  const airport = getAirport(world.airportId);
  const status = deriveAirportStatus(world);

  const activeFlights = world.aircraft.filter((a) => a.phase !== 'arrived');
  const recentEvents = [...world.events].slice(-8).reverse();

  return (
    <div className="space-y-4">
      {/* Airport identity strip */}
      <div className="panel flex flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="mono rounded border border-avia-cyan/40 bg-avia-cyan/10 px-1.5 py-0.5 text-[11px] font-bold text-avia-cyan">
              {airport.icao}
            </span>
            <span className="mono text-[11px] text-slate-500">/ {airport.iata}</span>
            <Badge tone={status.operational ? (status.runwayClosures ? 'amber' : 'green') : 'red'}>
              {status.statusLabel}
            </Badge>
          </div>
          <h1 className="mt-1 truncate text-lg font-semibold tracking-tight text-white">{airport.name}</h1>
          <p className="text-[11px] text-slate-500">
            {airport.city}, {airport.country} · {airport.lat.toFixed(4)}°, {airport.lon.toFixed(4)}° ·{' '}
            {airport.elevationFt} ft AMSL
          </p>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4 lg:grid-cols-6">
          <Stat label="Active aircraft" value={status.activeAircraft} tone="cyan" />
          <Stat label="Taxiing" value={status.taxiing} />
          <Stat label="On approach" value={status.approach} tone="blue" />
          <Stat label="Preparing dep." value={status.departing} />
          <Stat label="Runways available" value={status.runwaysAvailable} tone="green" />
          <Stat label="Runway closures" value={status.runwayClosures} tone={status.runwayClosures ? 'amber' : 'neutral'} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Panel
            title="Live airport operations"
            subtitle={`${airport.name} — movement area`}
            actions={
              <>
                <button className="btn btn-sm" onClick={() => setModule('airport')}>
                  Airport Explorer
                </button>
                <button className="btn btn-sm btn-primary" onClick={() => setModule('taxisim')}>
                  Open TaxiSim
                </button>
              </>
            }
            noPad
            bodyClassName="p-2"
          >
            <div className="h-[420px]">
              <AirportMap />
            </div>
          </Panel>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel title="Active flights" subtitle={`${activeFlights.length} of ${world.aircraft.length} aircraft`} noPad>
              <div className="max-h-[260px] overflow-y-auto">
                {activeFlights.length === 0 ? (
                  <EmptyState
                    title="No aircraft in the simulation"
                    body="Spawn an aircraft from TaxiSim or load a scenario to begin."
                    action={
                      <button className="btn btn-primary btn-sm" onClick={() => setModule('scenarios')}>
                        Load a scenario
                      </button>
                    }
                  />
                ) : (
                  <table className="w-full text-left">
                    <thead className="sticky top-0 bg-panel">
                      <tr className="text-[9.5px] uppercase tracking-wider text-slate-500">
                        <th className="px-3 py-1.5 font-medium">Callsign</th>
                        <th className="px-2 py-1.5 font-medium">Type</th>
                        <th className="px-2 py-1.5 font-medium">Stand</th>
                        <th className="px-2 py-1.5 font-medium">Phase</th>
                        <th className="px-2 py-1.5 text-right font-medium">GS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeFlights.map((a) => {
                        const type = getAircraftType(a.typeId);
                        return (
                          <tr
                            key={a.id}
                            className="cursor-pointer border-t border-panel-edge/50 text-[11.5px] transition hover:bg-navy-800/60"
                            onClick={() => {
                              selectAircraft(a.id);
                              setModule('taxisim');
                            }}
                          >
                            <td className="mono px-3 py-1.5 font-semibold text-slate-100">{a.callsign}</td>
                            <td className="px-2 py-1.5 text-slate-400">{type.icaoType}</td>
                            <td className="mono px-2 py-1.5 text-slate-400">{a.standId ?? '—'}</td>
                            <td className="px-2 py-1.5">
                              <Badge tone={PHASE_TONE[a.phase] ?? 'neutral'}>{a.phase.replace('-', ' ')}</Badge>
                            </td>
                            <td className="mono px-2 py-1.5 text-right text-slate-300">
                              {Math.round(a.groundSpeedMs * 1.94384)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </Panel>

            <Panel title="Runway status" subtitle="Shared across TaxiSim, RunwayIQ and FlightDeck">
              <div className="space-y-2.5">
                {airport.runways.map((runway) => {
                  const s = world.runwayStatus.find((x) => x.runwayId === runway.id);
                  const occupant = world.aircraft.find((a) => a.id === s?.occupiedBy);
                  const utilisation = Math.min(100, ((s?.utilizationSec ?? 0) / Math.max(1, world.clock.time)) * 100);
                  return (
                    <div key={runway.id} className="rounded border border-panel-edge bg-navy-900/60 p-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="mono text-sm font-bold text-white">
                            {runway.designator}/{runway.reciprocal}
                          </span>
                          <span className="mono text-[10px] text-slate-500">{runway.lengthM} m</span>
                        </div>
                        <Badge tone={s?.closed ? 'red' : occupant ? 'amber' : 'green'}>
                          {s?.closed ? 'Closed' : occupant ? `Occupied · ${occupant.callsign}` : 'Available'}
                        </Badge>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <ProgressBar value={utilisation} tone={utilisation > 70 ? 'amber' : 'cyan'} height={4} />
                        <span className="mono w-10 shrink-0 text-right text-[10px] text-slate-500">
                          {utilisation.toFixed(0)}%
                        </span>
                      </div>
                      <div className="mt-1.5 flex justify-between text-[10px] text-slate-500">
                        <span>{s?.movements ?? 0} movements</span>
                        <span>{runway.surface} · ILS {runway.ils ? 'equipped' : 'not fitted'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>
        </div>

        <div className="space-y-4">
          <Panel title="Environment" subtitle={describeWeather(world.weather)}>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Temperature" value={world.weather.temperatureC.toFixed(0)} unit="°C" size="sm" />
              <Stat label="QNH" value={world.weather.qnhHpa} unit="hPa" size="sm" />
              <Stat
                label="Wind"
                value={`${world.weather.windDirectionDeg.toString().padStart(3, '0')}/${world.weather.windSpeedKt}`}
                unit="°kt"
                size="sm"
                tone="cyan"
              />
              <Stat label="Visibility" value={(world.weather.visibilityM / 1000).toFixed(1)} unit="km" size="sm" />
            </div>
            <div className="mt-3">
              <DataRow label="Precipitation" value={world.weather.precipitation} />
              <DataRow label="Runway condition" value={world.weather.runwayCondition} />
              <DataRow label="Cloud base" value={`${world.weather.cloudBaseFt} ft`} />
            </div>
            <button className="btn btn-sm mt-3 w-full" onClick={() => setModule('settings')}>
              Adjust environment
            </button>
          </Panel>

          <Panel title="Integrated workflow" subtitle="One continuous simulation">
            <ol className="space-y-1.5">
              {[
                ['Airport selection', 'airport'],
                ['Aircraft selection', 'aircraft'],
                ['Runway analysis', 'runwayiq'],
                ['Cockpit preparation', 'flightdeck'],
                ['Taxi assignment', 'taxisim'],
                ['Ground movement', 'taxisim'],
                ['Runway entry', 'taxisim'],
                ['Takeoff', 'flightdeck'],
                ['Flight', 'flightdeck'],
                ['Landing', 'flightdeck'],
                ['Taxi to stand', 'taxisim'],
              ].map(([label, module], i) => (
                <li key={label}>
                  <button
                    onClick={() => setModule(module)}
                    className="flex w-full items-center gap-2 rounded px-1 py-1 text-left text-[11px] text-slate-400 transition hover:bg-navy-800 hover:text-slate-100"
                  >
                    <span className="mono grid h-4 w-4 shrink-0 place-items-center rounded-sm border border-panel-edge bg-navy-900 text-[8.5px] text-slate-500">
                      {i + 1}
                    </span>
                    <span className="flex-1">{label}</span>
                    <span className="text-[9px] uppercase tracking-wider text-slate-600">{module}</span>
                  </button>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel
            title="Operational event log"
            subtitle={`Sim time ${formatSimTime(world.clock.time)}`}
            noPad
            actions={
              <button className="btn btn-sm" onClick={() => setModule('operations')}>
                All events
              </button>
            }
          >
            <div className="max-h-[240px] overflow-y-auto p-2">
              {recentEvents.length === 0 ? (
                <p className="px-1 py-4 text-center text-[11px] text-slate-500">
                  No events yet. Start the simulation and move an aircraft.
                </p>
              ) : (
                <ul className="space-y-1">
                  {recentEvents.map((e) => (
                    <li key={e.id} className="flex gap-2 rounded px-1 py-1">
                      <span className="mono shrink-0 text-[9.5px] text-slate-600">{formatSimTime(e.t)}</span>
                      <span
                        className={`min-w-0 text-[10.5px] leading-snug ${
                          e.severity === 'critical'
                            ? 'text-avia-red'
                            : e.severity === 'warning'
                              ? 'text-avia-amber'
                              : e.severity === 'caution'
                                ? 'text-avia-amber/80'
                                : 'text-slate-400'
                        }`}
                      >
                        {e.message}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
        </div>
      </div>

      <Panel title="Shared platform state" subtitle="The same aircraft and airport records feed every module">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-7">
          <Stat label="Aircraft records" value={9} tone="cyan" />
          <Stat label="Airports loaded" value={8} />
          <Stat label="Stands modelled" value={airport.stands.length} />
          <Stat label="Taxiway segments" value={airport.taxiEdges.length} />
          <Stat label="Taxi nodes" value={airport.taxiNodes.length} />
          <Stat label="Simulation tick" value={world.clock.tick} />
          <Stat label="Weather source" value="Shared" tone="green" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => setModule('aircraft')}>
            Aircraft database
          </button>
          <button className="btn btn-sm" onClick={() => setModule('airports')}>
            Airport database
          </button>
          <button className="btn btn-sm" onClick={() => setModule('runwayiq')}>
            RunwayIQ performance
          </button>
          <button className="btn btn-sm" onClick={() => setModule('flightdeck')}>
            FlightDeck Challenge
          </button>
        </div>
        <p className="mt-3 border-t border-panel-edge pt-2 text-[10px] leading-relaxed text-slate-600">
          {airport.dataNote}
        </p>
      </Panel>

      <SectionTitle note="All figures derived from the running simulation">Operational summary</SectionTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Panel title="Ground movement">
          <DataRow label="Aircraft taxiing" value={status.taxiing} />
          <DataRow label="Segments closed" value={status.blockedSegments} />
          <DataRow label="Conflicts detected" value={world.stats.conflictsDetected} />
          <DataRow label="Emergency vehicles" value={world.vehicles.length} />
        </Panel>
        <Panel title="Runway operations">
          <DataRow label="Takeoffs" value={world.stats.takeoffs} />
          <DataRow label="Landings" value={world.stats.landings} />
          <DataRow label="Runway busy time" value={`${(world.stats.runwayBusySec / 60).toFixed(1)} min`} />
          <DataRow label="Runway on approach" value={status.onRunway} />
        </Panel>
        <Panel title="Flights">
          <DataRow label="Spawned" value={world.stats.flightsSpawned} />
          <DataRow label="Completed" value={world.stats.flightsCompleted} />
          <DataRow
            label="Average taxi"
            value={`${
              world.stats.taxiSamples > 0 ? (world.stats.totalTaxiTimeSec / world.stats.taxiSamples / 60).toFixed(1) : '0.0'
            } min`}
          />
          <DataRow label="Airborne now" value={status.airborne} />
        </Panel>
        <Panel title="Airport capacity">
          <DataRow label="Stands" value={airport.stands.length} />
          <DataRow label="Terminals" value={airport.terminals.length} />
          <DataRow label="Runways" value={airport.runways.length} />
          <DataRow label="Pavements" value={airport.pavements.length} />
        </Panel>
      </div>
    </div>
  );
}
