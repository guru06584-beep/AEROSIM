import { useMemo } from 'react';
import { useSimStore } from '../store/useSimStore';
import { getAirport, runwayEnds } from '../data/airports';
import { getAircraftType } from '../data/aircraft';
import { PFD, ND, EngineGauges } from '../components/Instruments';
import { Badge, DataRow, EmptyState, Panel, ProgressBar, SliderField, Stat } from '../components/ui';
import { avionicsAvailable, electricalBusesPowered } from '../simulation/systems';

const EMERGENCIES = [
  { id: 'engine-failure', label: 'Engine failure' },
  { id: 'hydraulic-failure', label: 'Hydraulic failure' },
  { id: 'electrical-failure', label: 'Electrical failure' },
  { id: 'gear-malfunction', label: 'Gear malfunction' },
  { id: 'bird-strike', label: 'Bird strike' },
  { id: 'windshear', label: 'Windshear' },
  { id: 'instrument-failure', label: 'Instrument failure' },
  { id: 'runway-excursion', label: 'Runway excursion' },
];

export default function FlightDeck() {
  const world = useSimStore((s) => s.world);
  const focusAircraftId = useSimStore((s) => s.focusAircraftId);
  const focusAircraft = useSimStore((s) => s.focusAircraft);
  const spawn = useSimStore((s) => s.spawn);
  const setControl = useSimStore((s) => s.setControl);
  const setAp = useSimStore((s) => s.setAp);
  const toggleBattery = useSimStore((s) => s.toggleBattery);
  const toggleEngine = useSimStore((s) => s.toggleEngine);
  const toggleGear = useSimStore((s) => s.toggleGear);
  const setFlaps = useSimStore((s) => s.setFlaps);
  const toggleAutopilot = useSimStore((s) => s.toggleAutopilot);
  const toggleAutothrust = useSimStore((s) => s.toggleAutothrust);
  const toggleParkBrake = useSimStore((s) => s.toggleParkBrake);
  const declareEmergency = useSimStore((s) => s.declareEmergency);
  const clearFailures = useSimStore((s) => s.clearFailures);
  const configureApproach = useSimStore((s) => s.configureApproach);
  const lineUp = useSimStore((s) => s.lineUp);
  const finishScenario = useSimStore((s) => s.finishScenario);
  const setPaused = useSimStore((s) => s.setPaused);

  const airport = getAirport(world.airportId);
  const aircraft = world.aircraft.find((a) => a.id === focusAircraftId) ?? world.aircraft[0] ?? null;
  const type = aircraft ? getAircraftType(aircraft.typeId) : null;

  const checklist = useMemo(() => {
    if (!aircraft) return [];
    const systems = aircraft.systems;
    return [
      { label: 'Battery on / electrical buses powered', ok: systems.batteryOn || systems.generatorsOnline > 0 },
      { label: 'Both engines running', ok: systems.engineRunning.every(Boolean) },
      { label: 'Hydraulic pressure above 2,500 psi', ok: systems.hydraulicPressurePsi[0] > 2500 },
      { label: 'Landing gear down', ok: systems.gearDown },
      { label: 'Flaps set for departure (≥ 1)', ok: systems.flaps >= 1 },
      { label: 'Parking brake released for taxi', ok: !systems.parkBrake },
    ];
  }, [aircraft]);

  const allOk = checklist.every((c) => c.ok);

  if (!aircraft || !type) {
    return (
      <div className="space-y-4">
        <div>
          <div className="kicker">FlightDeck Challenge</div>
          <h1 className="mt-1 text-lg font-semibold text-white">Cockpit simulator</h1>
        </div>
        <Panel title="No aircraft available" subtitle="Spawn an A320neo to enter the flight deck">
          <EmptyState
            title="Cockpit cold and dark"
            body="Spawn an aircraft, or load a FlightDeck scenario, to power up the cockpit and fly the aircraft."
            action={
              <div className="mt-2 flex gap-2">
                <button className="btn btn-primary" onClick={() => spawn('a320neo')}>
                  Spawn A320neo
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    useSimStore.getState().setModule('scenarios');
                  }}
                >
                  Load a scenario
                </button>
              </div>
            }
          />
        </Panel>
      </div>
    );
  }

  const systems = aircraft.systems;
  const throttle = aircraft.controls.throttle;
  const avionics = avionicsAvailable(systems);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="kicker">FlightDeck Challenge · {type.manufacturer} {type.model}</div>
          <h1 className="mt-1 flex items-center gap-2 text-lg font-semibold tracking-tight text-white">
            {aircraft.callsign}
            <Badge tone={aircraft.phase === 'emergency' ? 'red' : 'cyan'}>{aircraft.phase.replace('-', ' ')}</Badge>
            {systems.masterWarning && <Badge tone="red">Master warning</Badge>}
            {!avionics && <Badge tone="amber">Avionics degraded</Badge>}
          </h1>
          <p className="text-[11px] text-slate-500">
            {airport.icao} · RWY {aircraft.assignedRunwayEnd ?? '—'} · {Math.round(aircraft.altitudeFt)} ft ·{' '}
            {Math.round(aircraft.iasKt)} kt
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            className="select max-w-[220px] py-1 text-[11px]"
            value={aircraft.id}
            onChange={(e) => focusAircraft(e.target.value)}
          >
            {world.aircraft.map((a) => (
              <option key={a.id} value={a.id}>
                {a.callsign} — {getAircraftType(a.typeId).icaoType} ({a.phase})
              </option>
            ))}
          </select>
          <button
            className="btn btn-sm"
            onClick={() => {
              const end = runwayEnds(airport)[0];
              if (end) configureApproach(aircraft.id, end.runwayId, end.designator);
            }}
          >
            Set on final
          </button>
          <button className="btn btn-sm" onClick={() => setPaused(!world.clock.paused)}>
            {world.clock.paused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Panel title="Primary flight display" subtitle="PFD · attitude, speed, altitude, heading" noPad bodyClassName="p-2">
              <div className="h-[300px]">
                <PFD aircraft={aircraft} type={type} weather={world.weather} />
              </div>
            </Panel>
            <Panel title="Navigation display" subtitle="ND · heading-up plan view with active taxi/flight route" noPad bodyClassName="p-2">
              <div className="h-[300px]">
                <ND aircraft={aircraft} type={type} />
              </div>
            </Panel>
          </div>

          <Panel
            title="Flight control unit"
            subtitle="Autopilot targets are applied by the autopilot when AP and A/THR are engaged"
            actions={
              <div className="flex gap-1">
                <button
                  className={`btn btn-sm ${systems.autopilotOn ? 'btn-primary' : ''}`}
                  onClick={() => toggleAutopilot(aircraft.id)}
                >
                  AP {systems.autopilotOn ? 'ON' : 'OFF'}
                </button>
                <button
                  className={`btn btn-sm ${systems.autothrustOn ? 'btn-primary' : ''}`}
                  onClick={() => toggleAutothrust(aircraft.id)}
                >
                  A/THR {systems.autothrustOn ? 'ON' : 'OFF'}
                </button>
              </div>
            }
          >
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'SPD', value: aircraft.ap.speedKt, unit: 'kt', onChange: (v: number) => setAp(aircraft.id, { speedKt: v }) },
                { label: 'HDG', value: Math.round(aircraft.ap.headingDeg), unit: '°', onChange: (v: number) => setAp(aircraft.id, { headingDeg: v }) },
                { label: 'ALT', value: aircraft.ap.altitudeFt, unit: 'ft', onChange: (v: number) => setAp(aircraft.id, { altitudeFt: v }) },
              ].map((f) => (
                <div key={f.label} className="rounded border border-panel-edge bg-navy-950 p-2">
                  <div className="kicker">{f.label}</div>
                  <div className="mono text-xl font-semibold text-avia-cyan">
                    {f.value}
                    <span className="ml-1 text-[9px] uppercase text-slate-500">{f.unit}</span>
                  </div>
                  <div className="mt-1 flex gap-1">
                    <button
                      className="btn btn-sm flex-1 p-0"
                      onClick={() => f.onChange(f.value - (f.label === 'ALT' ? 1000 : 1))}
                    >
                      −
                    </button>
                    <button
                      className="btn btn-sm flex-1 p-0"
                      onClick={() => f.onChange(f.value + (f.label === 'ALT' ? 1000 : 1))}
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                className="btn btn-sm"
                onClick={() =>
                  setAp(aircraft.id, {
                    altitudeFt: Math.max(3000, Math.round(aircraft.altitudeFt / 1000) * 1000),
                    headingDeg: Math.round(aircraft.headingDeg / 10) * 10,
                    speedKt: Math.max(140, Math.round(aircraft.iasKt / 5) * 5),
                  })
                }
              >
                Sync to current state
              </button>
              <button className="btn btn-sm" onClick={() => toggleParkBrake(aircraft.id)}>
                {systems.parkBrake ? 'Release park brake' : 'Set park brake'}
              </button>
              <span className="ml-auto self-center text-[10px] text-slate-500">
                {aircraft.systems.failures.length > 0 ? `${aircraft.systems.failures.length} active failure(s)` : 'No active failures'}
              </span>
            </div>
          </Panel>

          <Panel title="Thrust & flight controls" subtitle="Sidestick, throttle and high-lift devices">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SliderField
                label="Pitch (nose up / down)"
                value={Number(aircraft.controls.pitchInput.toFixed(2))}
                min={-1}
                max={1}
                step={0.05}
                format={(v) => v.toFixed(2)}
                onChange={(v) => setControl(aircraft.id, { pitchInput: v })}
              />
              <SliderField
                label="Roll (left / right)"
                value={Number(aircraft.controls.rollInput.toFixed(2))}
                min={-1}
                max={1}
                step={0.05}
                format={(v) => v.toFixed(2)}
                onChange={(v) => setControl(aircraft.id, { rollInput: v })}
              />
              <SliderField
                label="Throttle"
                value={Number(throttle.toFixed(2))}
                min={0}
                max={1}
                step={0.01}
                format={(v) => `${(v * 100).toFixed(0)}%`}
                onChange={(v) => setControl(aircraft.id, { throttle: v })}
              />
              <SliderField
                label="Speedbrake"
                value={Number(aircraft.controls.speedbrake.toFixed(2))}
                min={0}
                max={1}
                step={0.05}
                format={(v) => `${(v * 100).toFixed(0)}%`}
                onChange={(v) => setControl(aircraft.id, { speedbrake: v })}
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[0, 0.35, 0.7, 1].map((v, i) => (
                <button
                  key={v}
                  className={`btn btn-sm ${Math.abs(throttle - v) < 0.02 ? 'btn-primary' : ''}`}
                  onClick={() => setControl(aircraft.id, { throttle: v })}
                >
                  {['IDLE', 'CLB', 'FLEX', 'TOGA'][i]}
                </button>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className="btn" onClick={() => setControl(aircraft.id, { pitchInput: 0, rollInput: 0, yawInput: 0 })}>
                Centre controls
              </button>
              <button className={`btn ${systems.gearDown ? '' : 'btn-warn'}`} onClick={() => toggleGear(aircraft.id)}>
                Gear {systems.gearDown ? 'DOWN' : 'UP'}
              </button>
            </div>

            <div className="mt-3">
              <div className="kicker mb-1">Flap lever</div>
              <div className="grid grid-cols-5 gap-1">
                {[0, 1, 2, 3, 4].map((f) => (
                  <button
                    key={f}
                    className={`btn btn-sm ${systems.flaps === f ? 'btn-primary' : ''}`}
                    onClick={() => setFlaps(aircraft.id, f)}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[9.5px] uppercase tracking-wider text-slate-500">
                <span>Up</span>
                <span>Flaps {systems.flaps}</span>
                <span>Full</span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                className={`btn ${systems.parkBrake ? 'btn-warn' : ''}`}
                onClick={() => toggleParkBrake(aircraft.id)}
              >
                {systems.parkBrake ? 'Park brake SET' : 'Park brake OFF'}
              </button>
              <button className="btn" onClick={() => toggleBattery(aircraft.id)}>
                Battery {systems.batteryOn ? 'ON' : 'OFF'}
              </button>
            </div>

            {aircraft.phase === 'lineup' && (
              <div className="mt-3 rounded border border-avia-cyan/40 bg-avia-cyan/5 px-2 py-1.5 text-[10.5px] text-avia-cyan">
                Cleared for takeoff. Advance the throttle above 60% to begin the takeoff roll — the aircraft rotates at{' '}
                {type.vrKt} kt.
              </div>
            )}
          </Panel>

          <Panel title="Phase checklist" subtitle={`${checklist.filter((c) => c.ok).length}/${checklist.length} items complete`}>
            <div className="space-y-1">
              {checklist.map((item) => (
                <div key={item.label} className="flex items-center gap-2 text-[11px]">
                  <span
                    className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded-sm border text-[8px] ${
                      item.ok
                        ? 'border-avia-green/50 bg-avia-green/15 text-avia-green'
                        : 'border-panel-edge bg-navy-900 text-slate-600'
                    }`}
                  >
                    {item.ok ? '✓' : ''}
                  </span>
                  <span className={item.ok ? 'text-slate-400' : 'text-slate-300'}>{item.label}</span>
                </div>
              ))}
            </div>
            {!allOk && (
              <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
                Aircraft systems are interdependent: an electrical failure removes instrument availability, and a
                hydraulic failure reduces control authority, gear and flap actuation.
              </p>
            )}
          </Panel>
        </div>

        <div className="space-y-3">
          <Panel title="Engine indications" subtitle={`${type.engines.count} × ${type.engines.model}`}>
            <EngineGauges aircraft={aircraft} type={type} />
            <div className="mt-2 flex gap-1.5">
              <button
                className="btn btn-sm flex-1"
                onClick={() => {
                  systems.engineRunning.forEach((running, i) => {
                    if (!running) toggleEngine(aircraft.id, i);
                  });
                }}
              >
                Start engines
              </button>
              <button
                className="btn btn-sm flex-1"
                onClick={() => {
                  systems.engineRunning.forEach((running, i) => {
                    if (running) toggleEngine(aircraft.id, i);
                  });
                }}
              >
                Shutdown
              </button>
            </div>
            <div className="mt-2">
              <DataRow label="Fuel on board" value={`${Math.round(systems.fuelOnBoardKg).toLocaleString()} kg`} />
              <DataRow label="Generators online" value={systems.generatorsOnline} />
              <DataRow label="Control authority" value={`${(systems.controlAuthority * 100).toFixed(0)}%`} />
            </div>
          </Panel>

          <Panel title="Aircraft systems" subtitle="Electrical, hydraulic and configuration">
            <div className="space-y-2.5">
              <div>
                <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                  <span>Electrical buses</span>
                  <span className={electricalBusesPowered(systems) ? 'text-avia-green' : 'text-avia-red'}>
                    {electricalBusesPowered(systems) ? 'POWERED' : 'UNPOWERED'}
                  </span>
                </div>
                <ProgressBar value={electricalBusesPowered(systems) ? 100 : 0} tone={electricalBusesPowered(systems) ? 'green' : 'red'} height={4} />
              </div>
              {systems.hydraulicPressurePsi.map((psi, i) => (
                <div key={i}>
                  <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                    <span>Hydraulic system {['G', 'B', 'Y'][i]}</span>
                    <span className={`mono ${psi < 2000 ? 'text-avia-red' : 'text-slate-300'}`}>{Math.round(psi)} psi</span>
                  </div>
                  <ProgressBar value={psi} max={3000} tone={psi < 2000 ? 'red' : psi < 2800 ? 'amber' : 'cyan'} height={4} />
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Stat label="Gear" value={systems.gearPosition >= 1 ? 'DOWN' : systems.gearPosition <= 0 ? 'UP' : 'TRANSIT'} size="sm" tone={systems.gearDown ? 'green' : 'amber'} />
                <Stat label="Flaps" value={systems.flaps} size="sm" tone="cyan" />
              </div>
              {systems.failures.length > 0 && (
                <div className="rounded border border-avia-red/40 bg-avia-red/10 px-2 py-1.5">
                  <div className="kicker text-avia-red">Active failures</div>
                  <ul className="mt-1 space-y-0.5">
                    {systems.failures.map((f) => (
                      <li key={f} className="mono text-[10px] text-avia-red/90">
                        • {f.replace(/-/g, ' ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Emergency scenarios" subtitle="Injected in the live simulation">
            <div className="grid grid-cols-2 gap-1.5">
              {EMERGENCIES.map((e) => (
                <button
                  key={e.id}
                  className="btn btn-sm btn-danger justify-start text-left"
                  onClick={() => declareEmergency(aircraft.id, e.id)}
                >
                  {e.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-1.5">
              <button className="btn btn-sm flex-1" onClick={() => clearFailures(aircraft.id)}>
                Reset failures
              </button>
              <button
                className="btn btn-sm flex-1"
                onClick={() => {
                  const end = runwayEnds(airport).find((e) => e.designator === aircraft.assignedRunwayEnd) ?? runwayEnds(airport)[0];
                  if (end) configureApproach(aircraft.id, end.runwayId, end.designator);
                }}
              >
                Position on final
              </button>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
              An emergency is evaluated against the aircraft state: control authority, flight parameters, time and
              completion of the approach.
            </p>
          </Panel>

          {world.scenario && (
            <Panel
              title="Scenario objectives"
              subtitle="Live evaluation"
              actions={
                <button className="btn btn-sm btn-primary" onClick={finishScenario}>
                  Evaluate
                </button>
              }
            >
              <div className="space-y-1">
                {world.scenario.objectives.map((o) => (
                  <div key={o.id} className="flex items-start gap-2 text-[11px]">
                    <span
                      className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${o.met ? 'bg-avia-green' : 'bg-slate-600'}`}
                    />
                    <span className={o.met ? 'text-slate-300' : 'text-slate-500'}>{o.label}</span>
                  </div>
                ))}
              </div>
              {world.scenario.finishedAt !== null && (
                <div className="mt-2 rounded border border-avia-cyan/40 bg-avia-cyan/5 px-2 py-1.5">
                  <div className="mono text-sm text-avia-cyan">
                    Score {world.scenario.score}/100 · grade {world.scenario.grade}
                  </div>
                </div>
              )}
            </Panel>
          )}

          <Panel title="Aircraft state">
            <DataRow label="Position" value={`${aircraft.x.toFixed(0)}, ${aircraft.y.toFixed(0)} m`} />
            <DataRow label="Pitch / bank" value={`${aircraft.pitchDeg.toFixed(1)}° / ${aircraft.rollDeg.toFixed(1)}°`} />
            <DataRow label="Vertical speed" value={`${Math.round(aircraft.verticalSpeedFpm)} fpm`} />
            <DataRow label="Ground speed" value={`${Math.round(aircraft.groundSpeedMs * 1.94384)} kt`} />
            <DataRow label="Simulation" value={world.clock.paused ? 'Paused' : `${world.clock.speed}× running`} />
            <div className="mt-2 flex gap-1.5">
              <button
                className="btn btn-sm flex-1"
                onClick={() => {
                  if (aircraft.phase === 'holding') lineUp(aircraft.id);
                }}
                disabled={aircraft.phase !== 'holding'}
              >
                Line up
              </button>
              <button className="btn btn-sm flex-1" onClick={() => focusAircraft(null)}>
                Release controls
              </button>
            </div>
          </Panel>

          <p className="rounded border border-avia-amber/30 bg-avia-amber/5 p-2.5 text-[10px] leading-relaxed text-amber-200/80">
            This is an educational simplified flight model. It is not an approved pilot training device and must not
            be used for operational flight planning.
          </p>
        </div>
      </div>
    </div>
  );
}
