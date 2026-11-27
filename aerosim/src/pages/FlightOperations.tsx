import { useMemo, useState } from 'react';
import { useSimStore } from '../store/useSimStore';
import { getAirport, runwayEnds } from '../data/airports';
import { AIRCRAFT_TYPES, getAircraftType } from '../data/aircraft';
import { usePersistentState } from '../hooks/usePersistentState';
import { Badge, DataRow, EmptyState, NumberField, Panel, SelectField, Stat } from '../components/ui';
import { formatSimTime } from '../simulation/clock';
import { downloadJson, openReport } from '../services/reports';

interface ScheduledFlight {
  id: string;
  flightNumber: string;
  typeId: string;
  origin: string;
  destination: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  gateId: string;
  runwayDesignator: string;
}

const DEFAULT_SCHEDULE: ScheduledFlight[] = [
  {
    id: 'FL-1',
    flightNumber: 'SIA214',
    typeId: 'a350-900',
    origin: 'WSSS',
    destination: 'YSSY',
    scheduledDeparture: '08:20',
    scheduledArrival: '17:55',
    gateId: 'T3-101',
    runwayDesignator: '02C',
  },
  {
    id: 'FL-2',
    flightNumber: 'KLM838',
    typeId: 'b787-9',
    origin: 'WSSS',
    destination: 'EHAM',
    scheduledDeparture: '09:05',
    scheduledArrival: '21:40',
    gateId: 'T2-101',
    runwayDesignator: '20C',
  },
];

export default function FlightOperations() {
  const world = useSimStore((s) => s.world);
  const spawn = useSimStore((s) => s.spawn);
  const taxiToRunway = useSimStore((s) => s.taxiToRunway);
  const setModule = useSimStore((s) => s.setModule);
  const reports = useSimStore((s) => s.reports);
  const airport = getAirport(world.airportId);
  const ends = runwayEnds(airport);

  const [schedule, setSchedule] = usePersistentState<ScheduledFlight[]>('aerosim.schedule', DEFAULT_SCHEDULE);
  const [filter, setFilter] = useState<'all' | 'warning' | 'critical'>('all');
  const [draft, setDraft] = useState<ScheduledFlight>({
    id: '',
    flightNumber: 'SIA',
    typeId: 'a320neo',
    origin: airport.icao,
    destination: 'WSSS',
    scheduledDeparture: '12:00',
    scheduledArrival: '14:30',
    gateId: airport.stands[0]?.id ?? '',
    runwayDesignator: ends[0]?.designator ?? '',
  });

  const events = useMemo(() => {
    const list = [...world.events].reverse();
    if (filter === 'all') return list.slice(0, 120);
    return list.filter((e) => e.severity === filter).slice(0, 120);
  }, [world.events, filter]);

  const activeFlights = world.aircraft;

  const dispatch = (flight: ScheduledFlight) => {
    spawn(flight.typeId, flight.gateId, flight.flightNumber);
    const state = useSimStore.getState();
    const created = state.world.aircraft[state.world.aircraft.length - 1];
    if (created) {
      const end = ends.find((e) => e.designator === flight.runwayDesignator) ?? ends[0];
      if (end) taxiToRunway(created.id, end.runwayId, end.designator);
      useSimStore.getState().notify(`${flight.flightNumber} dispatched to runway ${end?.designator ?? ''}`);
    }
  };

  const addFlight = () => {
    if (!draft.flightNumber.trim()) return;
    setSchedule((prev) => [
      ...prev,
      { ...draft, id: `FL-${Date.now()}`, flightNumber: draft.flightNumber.toUpperCase().trim() },
    ]);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="kicker">Flight Operations · scheduling & statistics</div>
          <h1 className="mt-1 text-lg font-semibold tracking-tight text-white">{airport.icao} operations control</h1>
          <p className="text-[11px] text-slate-500">
            {activeFlights.length} active aircraft · {world.events.length} events · simulated {formatSimTime(world.clock.time)}
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            className="btn btn-sm"
            onClick={() =>
              openReport({
                title: `Operations report — ${airport.icao}`,
                airport,
                world,
                aircraft: activeFlights[0] ?? null,
                type: activeFlights[0] ? getAircraftType(activeFlights[0].typeId) : null,
                weather: world.weather,
                runwayId: activeFlights[0]?.runwayId ?? airport.runways[0].id,
                designator: activeFlights[0]?.assignedRunwayEnd ?? airport.runways[0].designator,
              })
            }
          >
            Export PDF report
          </button>
          <button
            className="btn btn-sm"
            onClick={() =>
              downloadJson('aerosim-operations.json', {
                airport: airport.icao,
                generatedAt: world.clock.time,
                aircraft: activeFlights,
                events: world.events,
                stats: world.stats,
                weather: world.weather,
              })
            }
          >
            Export JSON
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
        <Panel title="Flights"><Stat label="Spawned" value={world.stats.flightsSpawned} size="sm" tone="cyan" /></Panel>
        <Panel title="Completed"><Stat label="Parked" value={world.stats.flightsCompleted} size="sm" tone="green" /></Panel>
        <Panel title="Takeoffs"><Stat label="Departures" value={world.stats.takeoffs} size="sm" /></Panel>
        <Panel title="Landings"><Stat label="Arrivals" value={world.stats.landings} size="sm" /></Panel>
        <Panel title="Avg taxi">
          <Stat
            label="Per flight"
            value={
              world.stats.taxiSamples > 0 ? (world.stats.totalTaxiTimeSec / world.stats.taxiSamples / 60).toFixed(1) : '0.0'
            }
            unit="min"
            size="sm"
          />
        </Panel>
        <Panel title="Runway busy">
          <Stat label="Total" value={(world.stats.runwayBusySec / 60).toFixed(1)} unit="min" size="sm" tone="amber" />
        </Panel>
        <Panel title="Conflicts"><Stat label="Detected" value={world.stats.conflictsDetected} size="sm" tone={world.stats.conflictsDetected ? 'red' : 'neutral'} /></Panel>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3">
          <Panel title="Flight schedule" subtitle="Create a flight, then dispatch it into the live simulation" noPad>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left">
                <thead>
                  <tr className="text-[9.5px] uppercase tracking-wider text-slate-500">
                    <th className="px-3 py-1.5 font-medium">Flight</th>
                    <th className="px-2 py-1.5 font-medium">Aircraft</th>
                    <th className="px-2 py-1.5 font-medium">Route</th>
                    <th className="px-2 py-1.5 font-medium">STD</th>
                    <th className="px-2 py-1.5 font-medium">STA</th>
                    <th className="px-2 py-1.5 font-medium">Gate</th>
                    <th className="px-2 py-1.5 font-medium">Runway</th>
                    <th className="px-2 py-1.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.map((f) => {
                    const type = getAircraftType(f.typeId);
                    const live = world.aircraft.find((a) => a.callsign === f.flightNumber);
                    return (
                      <tr key={f.id} className="border-t border-panel-edge/50 text-[11px]">
                        <td className="mono px-3 py-1.5 font-semibold text-slate-100">
                          {f.flightNumber}
                          {live && (
                            <span className="ml-1.5">
                              <Badge tone={live.phase === 'arrived' ? 'green' : 'cyan'}>{live.phase}</Badge>
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-slate-400">{type.icaoType}</td>
                        <td className="mono px-2 py-1.5 text-slate-400">
                          {f.origin} → {f.destination}
                        </td>
                        <td className="mono px-2 py-1.5">{f.scheduledDeparture}</td>
                        <td className="mono px-2 py-1.5">{f.scheduledArrival}</td>
                        <td className="mono px-2 py-1.5">{f.gateId}</td>
                        <td className="mono px-2 py-1.5 text-avia-amber">{f.runwayDesignator}</td>
                        <td className="px-2 py-1.5 text-right">
                          <div className="flex justify-end gap-1">
                            <button className="btn btn-sm btn-primary" onClick={() => dispatch(f)}>
                              Dispatch
                            </button>
                            <button
                              className="btn btn-sm"
                              onClick={() => setSchedule((prev) => prev.filter((x) => x.id !== f.id))}
                            >
                              ✕
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {schedule.length === 0 && (
                    <tr>
                      <td colSpan={8}>
                        <EmptyState title="No scheduled flights" body="Add a flight below to build a schedule." />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Active flights" subtitle="Synchronised with TaxiSim and FlightDeck" noPad>
            <div className="max-h-[280px] overflow-y-auto">
              {activeFlights.length === 0 ? (
                <EmptyState title="No aircraft" body="Dispatch a scheduled flight to populate the operation." />
              ) : (
                <table className="w-full text-left">
                  <thead className="sticky top-0 bg-panel">
                    <tr className="text-[9.5px] uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-1.5 font-medium">Callsign</th>
                      <th className="px-2 py-1.5 font-medium">Type</th>
                      <th className="px-2 py-1.5 font-medium">Gate</th>
                      <th className="px-2 py-1.5 font-medium">Runway</th>
                      <th className="px-2 py-1.5 font-medium">Phase</th>
                      <th className="px-2 py-1.5 text-right font-medium">Taxi</th>
                      <th className="px-2 py-1.5 text-right font-medium" />
                    </tr>
                  </thead>
                  <tbody>
                    {activeFlights.map((a) => (
                      <tr key={a.id} className="border-t border-panel-edge/50 text-[11px]">
                        <td className="mono px-3 py-1.5 font-semibold text-slate-100">{a.callsign}</td>
                        <td className="px-2 py-1.5 text-slate-400">{getAircraftType(a.typeId).icaoType}</td>
                        <td className="mono px-2 py-1.5 text-slate-400">{a.standId ?? '—'}</td>
                        <td className="mono px-2 py-1.5 text-slate-400">{a.assignedRunwayEnd ?? '—'}</td>
                        <td className="px-2 py-1.5">
                          <Badge tone={a.phase === 'emergency' ? 'red' : a.motion === 'air' ? 'green' : 'cyan'}>
                            {a.phase.replace('-', ' ')}
                          </Badge>
                        </td>
                        <td className="mono px-2 py-1.5 text-right text-slate-400">{(a.taxiTimeSec / 60).toFixed(1)} min</td>
                        <td className="px-2 py-1.5 text-right">
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              useSimStore.getState().focusAircraft(a.id);
                              setModule('flightdeck');
                            }}
                          >
                            Cockpit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Panel>

          <Panel
            title="Operational event log"
            subtitle={`${world.events.length} recorded events`}
            noPad
            actions={
              <div className="flex gap-1">
                {(['all', 'warning', 'critical'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`rounded border px-1.5 py-0.5 text-[9.5px] uppercase tracking-wider ${
                      filter === f
                        ? 'border-avia-cyan/50 bg-avia-cyan/10 text-avia-cyan'
                        : 'border-panel-edge text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            }
          >
            <div className="max-h-[300px] overflow-y-auto">
              {events.length === 0 ? (
                <p className="p-4 text-center text-[11px] text-slate-500">No events recorded yet.</p>
              ) : (
                <ul className="divide-y divide-panel-edge/40">
                  {events.map((e) => (
                    <li key={e.id} className="flex items-start gap-2 px-3 py-1.5">
                      <span className="mono w-14 shrink-0 text-[9.5px] text-slate-600">{formatSimTime(e.t)}</span>
                      <span
                        className={`w-14 shrink-0 text-[9px] uppercase tracking-wider ${
                          e.severity === 'critical'
                            ? 'text-avia-red'
                            : e.severity === 'warning'
                              ? 'text-avia-amber'
                              : 'text-slate-500'
                        }`}
                      >
                        {e.category}
                      </span>
                      <span className="w-16 shrink-0 font-mono text-[10px] text-slate-400">{e.callsign ?? '—'}</span>
                      <span className="min-w-0 flex-1 text-[10.5px] text-slate-300">{e.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
        </div>

        <div className="space-y-3">
          <Panel title="Create flight" subtitle="Saved to local storage">
            <div className="space-y-2">
              <label className="block">
                <span className="label">Flight number</span>
                <input
                  className="input"
                  value={draft.flightNumber}
                  onChange={(e) => setDraft({ ...draft, flightNumber: e.target.value.toUpperCase() })}
                />
              </label>
              <SelectField
                label="Aircraft"
                value={draft.typeId}
                options={AIRCRAFT_TYPES.map((t) => ({ value: t.id, label: `${t.manufacturer} ${t.model}` }))}
                onChange={(value) => setDraft({ ...draft, typeId: value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="label">Origin</span>
                  <input className="input" value={draft.origin} onChange={(e) => setDraft({ ...draft, origin: e.target.value.toUpperCase() })} />
                </label>
                <label className="block">
                  <span className="label">Destination</span>
                  <input
                    className="input"
                    value={draft.destination}
                    onChange={(e) => setDraft({ ...draft, destination: e.target.value.toUpperCase() })}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="label">STD</span>
                  <input className="input" value={draft.scheduledDeparture} onChange={(e) => setDraft({ ...draft, scheduledDeparture: e.target.value })} />
                </label>
                <label className="block">
                  <span className="label">STA</span>
                  <input className="input" value={draft.scheduledArrival} onChange={(e) => setDraft({ ...draft, scheduledArrival: e.target.value })} />
                </label>
              </div>
              <SelectField
                label="Gate"
                value={draft.gateId}
                options={airport.stands.map((s) => ({ value: s.id, label: `${s.id} · max ${s.maxWingspanM} m` }))}
                onChange={(value) => setDraft({ ...draft, gateId: value })}
              />
              <SelectField
                label="Runway"
                value={draft.runwayDesignator}
                options={ends.map((e) => ({ value: e.designator, label: `${e.designator} (${e.lengthM} m)` }))}
                onChange={(value) => setDraft({ ...draft, runwayDesignator: value })}
              />
              <button className="btn btn-primary w-full" onClick={addFlight}>
                Add to schedule
              </button>
            </div>
          </Panel>

          <Panel title="Movement statistics">
            <DataRow label="Flights spawned" value={world.stats.flightsSpawned} />
            <DataRow label="Flights completed" value={world.stats.flightsCompleted} />
            <DataRow label="Takeoffs" value={world.stats.takeoffs} />
            <DataRow label="Landings" value={world.stats.landings} />
            <DataRow
              label="Average taxi time"
              value={`${world.stats.taxiSamples > 0 ? (world.stats.totalTaxiTimeSec / world.stats.taxiSamples / 60).toFixed(1) : '0.0'} min`}
            />
            <DataRow label="Runway utilisation" value={`${((world.stats.runwayBusySec / Math.max(1, world.clock.time * airport.runways.length)) * 100).toFixed(1)}%`} />
            <DataRow label="Traffic conflicts" value={world.stats.conflictsDetected} />
            <DataRow label="Emergency vehicles" value={world.vehicles.length} />
            <DataRow label="Simulated time" value={formatSimTime(world.clock.time)} />
          </Panel>

          <Panel title="Reports" subtitle="Generated this session">
            {reports.length === 0 ? (
              <p className="text-[11px] text-slate-500">No reports generated yet. Evaluate a scenario or export a report.</p>
            ) : (
              <ul className="space-y-1.5">
                {reports.slice(0, 5).map((r) => (
                  <li key={r.id} className="rounded border border-panel-edge bg-navy-900/60 px-2 py-1.5">
                    <div className="text-[11px] text-slate-200">{r.title}</div>
                    <div className="text-[10px] text-slate-500">{r.summary}</div>
                  </li>
                ))}
              </ul>
            )}
            <button
              className="btn btn-sm mt-2 w-full"
              onClick={() =>
                openReport({
                  title: 'AEROSIM operations snapshot',
                  airport,
                  world,
                  aircraft: activeFlights[0] ?? null,
                  type: activeFlights[0] ? getAircraftType(activeFlights[0].typeId) : null,
                  weather: world.weather,
                  runwayId: activeFlights[0]?.runwayId ?? airport.runways[0].id,
                  designator: activeFlights[0]?.assignedRunwayEnd ?? airport.runways[0].designator,
                })
              }
            >
              Generate printable report
            </button>
          </Panel>
        </div>
      </div>

      <Panel title="Movement reference" subtitle="Limits enforced by the ground movement model">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat label="Taxiway limit" value={15} unit="kt" size="sm" hint="Straight taxiway cruise" />
          <Stat label="Apron limit" value={10} unit="kt" size="sm" hint="Apron and stand taxilanes" />
          <Stat label="Crossing speed" value={6} unit="kt" size="sm" hint="Runway crossing clearance" />
          <Stat label="Acceleration" value={0.85} unit="m/s²" size="sm" hint="Ground acceleration limit" />
        </div>
      </Panel>
    </div>
  );
}
