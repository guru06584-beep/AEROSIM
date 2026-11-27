import { useMemo, useState } from 'react';
import { useSimStore } from '../store/useSimStore';
import { getAirport, runwayEnds } from '../data/airports';
import { AIRCRAFT_TYPES, getAircraftType } from '../data/aircraft';
import { AirportMap } from '../components/AirportMap';
import { Badge, DataRow, EmptyState, Panel, Stat } from '../components/ui';
import { formatSimTime } from '../simulation/clock';

export default function TaxiSim() {
  const world = useSimStore((s) => s.world);
  const selectedAircraftId = useSimStore((s) => s.selectedAircraftId);
  const selectAircraft = useSimStore((s) => s.selectAircraft);
  const spawn = useSimStore((s) => s.spawn);
  const removeAircraft = useSimStore((s) => s.removeAircraft);
  const taxiToRunway = useSimStore((s) => s.taxiToRunway);
  const taxiToStand = useSimStore((s) => s.taxiToStand);
  const lineUp = useSimStore((s) => s.lineUp);
  const configureApproach = useSimStore((s) => s.configureApproach);
  const toggleRunway = useSimStore((s) => s.toggleRunway);
  const toggleEdge = useSimStore((s) => s.toggleEdge);
  const dispatchVehicle = useSimStore((s) => s.dispatchVehicle);
  const setPaused = useSimStore((s) => s.setPaused);
  const airport = getAirport(world.airportId);

  const [spawnType, setSpawnType] = useState('a320neo');
  const [spawnStand, setSpawnStand] = useState(airport.stands.find((s) => !s.remote)?.id ?? '');
  const [runwayEnd, setRunwayEnd] = useState(runwayEnds(airport)[0]?.designator ?? '');
  const [standTarget, setStandTarget] = useState(airport.stands.find((s) => s.maxWingspanM >= 60)?.id ?? '');
  const [logFilter, setLogFilter] = useState<'all' | 'ground' | 'runway' | 'conflict'>('all');

  const aircraft = world.aircraft.find((a) => a.id === selectedAircraftId) ?? null;
  const type = aircraft ? getAircraftType(aircraft.typeId) : null;
  const ends = runwayEnds(airport);

  const taxiwayGroups = useMemo(() => {
    const map = new Map<string, { name: string; edgeIds: string[] }>();
    for (const edge of airport.taxiEdges) {
      const group = map.get(edge.name) ?? { name: edge.name, edgeIds: [] };
      group.edgeIds.push(edge.id);
      map.set(edge.name, group);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [airport]);

  const filteredEvents = useMemo(() => {
    const events = [...world.events].reverse();
    if (logFilter === 'all') return events.slice(0, 80);
    if (logFilter === 'conflict') return events.filter((e) => e.message.toLowerCase().includes('conflict')).slice(0, 60);
    return events.filter((e) => e.category === logFilter).slice(0, 60);
  }, [world.events, logFilter]);

  const compatibleStands = airport.stands.filter((s) => s.maxWingspanM >= getAircraftType(spawnType).wingspanM);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="kicker">TaxiSim · ground movement</div>
            <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-white">
              {airport.icao} surface operations
            </h1>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge tone={world.clock.paused ? 'amber' : 'green'}>{world.clock.paused ? 'Paused' : 'Running'}</Badge>
            <button className="btn btn-sm" onClick={() => setPaused(!world.clock.paused)}>
              {world.clock.paused ? 'Resume' : 'Pause'}
            </button>
            <button className="btn btn-sm" onClick={() => dispatchVehicle(airport.taxiNodes[4]?.id ?? '')}>
              Dispatch vehicle
            </button>
          </div>
        </div>

        <Panel
          title="Movement area"
          subtitle="Click an aircraft or taxiway to inspect · drag to pan · scroll to zoom"
          noPad
          bodyClassName="p-2"
        >
          <div className="h-[calc(100vh-350px)] min-h-[430px]">
            <AirportMap />
          </div>
        </Panel>

        <Panel
          title="Operational event log"
          subtitle={`${world.events.length} events recorded · sim ${formatSimTime(world.clock.time)}`}
          noPad
          actions={
            <div className="flex gap-1">
              {(['all', 'ground', 'runway', 'conflict'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setLogFilter(f)}
                  className={`rounded border px-1.5 py-0.5 text-[9.5px] uppercase tracking-wider ${
                    logFilter === f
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
          <div className="h-[150px] overflow-y-auto p-2">
            {filteredEvents.length === 0 ? (
              <p className="py-6 text-center text-[11px] text-slate-500">No events for this filter.</p>
            ) : (
              <ul className="space-y-0.5">
                {filteredEvents.map((e) => (
                  <li key={e.id} className="flex items-baseline gap-2 border-b border-panel-edge/30 px-1 py-1">
                    <span className="mono w-14 shrink-0 text-[9.5px] text-slate-600">{formatSimTime(e.t)}</span>
                    <span
                      className={`w-14 shrink-0 text-[9px] uppercase tracking-wider ${
                        e.category === 'runway'
                          ? 'text-avia-amber'
                          : e.category === 'ground'
                            ? 'text-avia-cyan/70'
                            : 'text-slate-500'
                      }`}
                    >
                      {e.category}
                    </span>
                    <span
                      className={`min-w-0 flex-1 text-[10.5px] ${
                        e.severity === 'critical'
                          ? 'text-avia-red'
                          : e.severity === 'warning' || e.severity === 'caution'
                            ? 'text-avia-amber'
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

      <div className="space-y-3">
        <Panel title="Fleet" subtitle={`${world.aircraft.length} aircraft on the surface`} noPad>
          <div className="max-h-[220px] overflow-y-auto">
            {world.aircraft.length === 0 ? (
              <EmptyState title="No aircraft" body="Spawn an aircraft below to begin ground operations." />
            ) : (
              world.aircraft.map((a) => {
                const t = getAircraftType(a.typeId);
                return (
                  <button
                    key={a.id}
                    onClick={() => selectAircraft(a.id)}
                    className={`flex w-full items-center gap-2 border-b border-panel-edge/40 px-2.5 py-1.5 text-left transition hover:bg-navy-800/60 ${
                      selectedAircraftId === a.id ? 'bg-avia-blue/10' : ''
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        a.phase === 'emergency' ? 'bg-avia-red' : a.motion === 'air' ? 'bg-avia-green' : 'bg-avia-cyan'
                      }`}
                    />
                    <span className="mono w-14 shrink-0 text-[11px] font-semibold text-slate-100">{a.callsign}</span>
                    <span className="w-10 shrink-0 text-[10px] text-slate-500">{t.icaoType}</span>
                    <span className="flex-1 truncate text-[10px] text-slate-400">{a.phase.replace('-', ' ')}</span>
                    <span className="mono text-[10px] text-slate-500">
                      {Math.round(a.groundSpeedMs * 1.94384)}kt
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </Panel>

        <Panel title="Spawn aircraft" subtitle="Placed at a compatible stand, ready for taxi">
          <div className="space-y-2">
            <label className="block">
              <span className="label">Aircraft type</span>
              <select className="select" value={spawnType} onChange={(e) => setSpawnType(e.target.value)}>
                {AIRCRAFT_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.manufacturer} {t.model} — {t.icaoType}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label">Stand</span>
              <select className="select" value={spawnStand} onChange={(e) => setSpawnStand(e.target.value)}>
                {compatibleStands.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} · {s.terminalId} · max {s.maxWingspanM} m
                  </option>
                ))}
              </select>
            </label>
            <button
              className="btn btn-primary w-full"
              onClick={() => spawn(spawnType, spawnStand)}
            >
              Spawn aircraft
            </button>
          </div>
        </Panel>

        <Panel title="Selected aircraft" subtitle={aircraft ? type?.model : 'No aircraft selected'}>
          {!aircraft || !type ? (
            <EmptyState title="Nothing selected" body="Select an aircraft on the map or from the fleet list." />
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="mono text-base font-bold text-white">{aircraft.callsign}</div>
                  <div className="text-[10px] text-slate-500">
                    {type.manufacturer} {type.model} · {aircraft.airportId}
                  </div>
                </div>
                <div className="text-right">
                  <Badge tone={aircraft.phase === 'emergency' ? 'red' : 'cyan'}>{aircraft.phase.replace('-', ' ')}</Badge>
                  <div className="mono mt-1 text-[10px] text-slate-500">
                    {Math.round(aircraft.groundSpeedMs * 1.94384)} kt GS
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 border-y border-panel-edge py-2">
                <Stat label="Stand" value={aircraft.standId ?? '—'} size="sm" />
                <Stat label="Runway" value={aircraft.assignedRunwayEnd ?? '—'} size="sm" tone="amber" />
                <Stat label="Altitude" value={Math.round(aircraft.altitudeFt)} unit="ft" size="sm" />
                <Stat label="Taxi time" value={(aircraft.taxiTimeSec / 60).toFixed(1)} unit="min" size="sm" />
              </div>

              <label className="block">
                <span className="label">Departure runway</span>
                <select className="select" value={runwayEnd} onChange={(e) => setRunwayEnd(e.target.value)}>
                  {ends.map((e) => (
                    <option key={e.designator} value={e.designator}>
                      {e.designator} · {e.lengthM} m
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn btn-primary w-full"
                onClick={() => {
                  const end = ends.find((e) => e.designator === runwayEnd);
                  if (end) taxiToRunway(aircraft.id, end.runwayId, end.designator);
                }}
              >
                Assign taxi route to runway
              </button>

              <div className="grid grid-cols-[1fr_auto] gap-1.5">
                <select className="select" value={standTarget} onChange={(e) => setStandTarget(e.target.value)}>
                  {airport.stands.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} · max {s.maxWingspanM} m
                    </option>
                  ))}
                </select>
                <button className="btn" onClick={() => taxiToStand(aircraft.id, standTarget)}>
                  Taxi
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  className="btn btn-warn"
                  disabled={aircraft.phase !== 'holding'}
                  onClick={() => {
                    lineUp(aircraft.id);
                    useSimStore.getState().setModule('flightdeck');
                    useSimStore.getState().focusAircraft(aircraft.id);
                  }}
                >
                  Line up · clear takeoff
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    const end = ends.find((e) => e.designator === runwayEnd);
                    if (end) {
                      configureApproach(aircraft.id, end.runwayId, end.designator);
                      useSimStore.getState().setModule('flightdeck');
                    }
                  }}
                >
                  Set on final
                </button>
              </div>

              {aircraft.route && (
                <div className="rounded border border-panel-edge bg-navy-900/60 p-2">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="kicker">Taxi route</span>
                    <span className="mono text-[10px] text-avia-cyan">
                      {(aircraft.route.totalLengthM / 1000).toFixed(2)} km
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {aircraft.route.edgeIds.length} segments → {aircraft.targetLabel ?? 'target'}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>
                      ETA {Math.max(1, Math.round((aircraft.route.totalLengthM - aircraft.distanceAlongRouteM) / 6))} s
                    </span>
                    <span>{aircraft.holdingReason ?? 'Clear'}</span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-navy-800">
                    <div
                      className="h-full rounded-full bg-avia-cyan"
                      style={{
                        width: `${Math.min(100, (aircraft.distanceAlongRouteM / Math.max(1, aircraft.route.totalLengthM)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {aircraft.holdingReason && (
                <div className="rounded border border-avia-amber/40 bg-avia-amber/5 px-2 py-1.5 text-[10px] text-avia-amber">
                  {aircraft.holdingReason}
                </div>
              )}

              <div className="flex gap-1.5">
                <button className="btn btn-sm flex-1" onClick={() => removeAircraft(aircraft.id)}>
                  Remove aircraft
                </button>
              </div>

              <div className="pt-1">
                <DataRow label="Origin" value={aircraft.origin} />
                <DataRow label="Destination" value={aircraft.destination} />
                <DataRow label="Created" value={`T+${Math.round(aircraft.createdAt)} s`} />
                <DataRow label="Conflicts" value={aircraft.conflictCount} />
              </div>
            </div>
          )}
        </Panel>

        <Panel title="Traffic conflicts" subtitle={`${world.conflicts.length} active`}>
          {world.conflicts.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              No proximity conflicts. Aircraft reserve taxiway segments and hold before occupied intersections.
            </p>
          ) : (
            <ul className="space-y-1">
              {world.conflicts.map((c) => {
                const a = world.aircraft.find((x) => x.id === c.aircraftA);
                const b = world.aircraft.find((x) => x.id === c.aircraftB);
                return (
                  <li key={c.id} className="rounded border border-avia-red/30 bg-avia-red/5 px-2 py-1.5">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="mono text-avia-red">
                        {a?.callsign} / {b?.callsign}
                      </span>
                      <span className="mono text-slate-400">{c.distanceM.toFixed(0)} m</span>
                    </div>
                    <div className="text-[9.5px] uppercase tracking-wider text-slate-500">{c.severity}</div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Runway closures" subtitle="Affects TaxiSim routing and RunwayIQ availability">
          <div className="space-y-1.5">
            {airport.runways.map((r) => {
              const s = world.runwayStatus.find((x) => x.runwayId === r.id);
              return (
                <div key={r.id} className="flex items-center justify-between gap-2">
                  <div>
                    <div className="mono text-[11px] text-slate-200">
                      {r.designator}/{r.reciprocal}
                    </div>
                    <div className="text-[9.5px] text-slate-500">{s?.closed ? s.reason : 'Available'}</div>
                  </div>
                  <button
                    className={`btn btn-sm ${s?.closed ? 'btn-warn' : ''}`}
                    onClick={() => toggleRunway(r.id)}
                  >
                    {s?.closed ? 'Reopen' : 'Close'}
                  </button>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="Taxiway restrictions" subtitle="Close a named taxiway for maintenance">
          <div className="max-h-[190px] space-y-1 overflow-y-auto pr-1">
            {taxiwayGroups.map((group) => {
              const closedCount = group.edgeIds.filter((id) => world.closedEdges.includes(id)).length;
              const allClosed = closedCount === group.edgeIds.length;
              return (
                <div key={group.name} className="flex items-center justify-between gap-2 rounded px-1 py-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`mono rounded border px-1.5 py-0.5 text-[10px] ${
                        allClosed
                          ? 'border-avia-red/40 bg-avia-red/10 text-avia-red'
                          : closedCount > 0
                            ? 'border-avia-amber/40 bg-avia-amber/10 text-avia-amber'
                            : 'border-panel-edge text-slate-300'
                      }`}
                    >
                      {group.name}
                    </span>
                    <span className="text-[9.5px] text-slate-500">{group.edgeIds.length} seg</span>
                  </div>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      if (allClosed) {
                        group.edgeIds.filter((id) => world.closedEdges.includes(id)).forEach((id) => toggleEdge(id));
                      } else {
                        group.edgeIds.filter((id) => !world.closedEdges.includes(id)).forEach((id) => toggleEdge(id));
                      }
                    }}
                  >
                    {allClosed ? 'Reopen' : 'Close'}
                  </button>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
    </div>
  );
}
