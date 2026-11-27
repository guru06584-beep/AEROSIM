import { useEffect, useMemo, useState } from 'react';
import { useSimStore } from '../store/useSimStore';
import { AIRPORTS, getAirport, runwayEnds } from '../data/airports';
import { AIRCRAFT_TYPES, getAircraftType } from '../data/aircraft';
import {
  SCENARIOS,
  buildScenarioWorld,
  getScenario,
  registerScenario,
  type ScenarioSpec,
} from '../simulation/scenarios';
import { weatherFromPreset, WEATHER_PRESETS } from '../simulation/weather';
import { usePersistentState } from '../hooks/usePersistentState';
import { AirportMap } from '../components/AirportMap';
import { Badge, DataRow, EmptyState, Panel, ProgressBar, SelectField } from '../components/ui';
import { formatSimTime } from '../simulation/clock';
import { openReport } from '../services/reports';

interface CustomScenario {
  id: string;
  name: string;
  airportId: string;
  typeId: string;
  weatherPreset: string;
  runwayId: string;
  gateId: string;
  departure: boolean;
}

export default function ScenarioManager() {
  const world = useSimStore((s) => s.world);
  const loadScenario = useSimStore((s) => s.loadScenario);
  const finishScenario = useSimStore((s) => s.finishScenario);
  const setPaused = useSimStore((s) => s.setPaused);
  const setModule = useSimStore((s) => s.setModule);
  const airport = getAirport(world.airportId);

  const [custom, setCustom] = usePersistentState<CustomScenario[]>('aerosim.scenarios', []);
  const [replayIndex, setReplayIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [draft, setDraft] = useState<CustomScenario>({
    id: '',
    name: 'Changi evening departure',
    airportId: 'WSSS',
    typeId: 'a320neo',
    weatherPreset: 'standard',
    runwayId: 'RWY-02C',
    gateId: 'T3-101',
    departure: true,
  });

  const replay = world.replay;
  const replayLength = replay.length;
  const scenarioKey = world.scenario?.scenarioId ?? null;

  // A newly loaded scenario starts its own recording; do not leave the player
  // pointing at a stale frame index from the previous run.
  useEffect(() => {
    setReplayIndex(0);
    setPlaying(false);
  }, [scenarioKey]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setReplayIndex((idx) => {
        if (idx + 1 >= replayLength) {
          setPlaying(false);
          return Math.max(0, replayLength - 1);
        }
        return idx + 1;
      });
    }, 220);
    return () => window.clearInterval(timer);
  }, [playing, replayLength]);

  const replayFrame = replay.length > 0 ? replay[Math.min(replayIndex, replay.length - 1)] : null;

  const activeScenario = world.scenario ? getScenario(world.scenario.scenarioId) : null;
  const objectivesMet = world.scenario?.objectives.filter((o) => o.met).length ?? 0;
  const objectivesTotal = world.scenario?.objectives.length ?? 0;

  const launchCustom = (c: CustomScenario) => {
    const spec: ScenarioSpec = {
      id: c.id,
      name: c.name,
      description: 'User-defined scenario.',
      airportId: c.airportId,
      typeId: c.typeId,
      category: 'Custom',
      weatherPreset: c.weatherPreset,
      weather: weatherFromPreset(c.weatherPreset),
      runwayId: c.runwayId,
      gateId: c.gateId,
      departure: c.departure,
      initialDelaySec: 0,
      plan: [{ typeId: c.typeId, standId: c.gateId, role: c.departure ? 'departure' : 'arrival' }],
      objectives: c.departure
        ? [
            { id: 'taxi-hold', label: 'Reach the departure holding point' },
            { id: 'airborne', label: 'Get the aircraft airborne' },
            { id: 'no-conflicts', label: 'Complete without traffic conflicts' },
          ]
        : [
            { id: 'landed', label: 'Land the aircraft on the assigned runway' },
            { id: 'taxi-hold', label: 'Vacate and reach a stand' },
            { id: 'no-conflicts', label: 'Complete without traffic conflicts' },
          ],
      disruptions: [],
      emergency: null,
    };
    // Register so live evaluation and the final score use this scenario's own
    // objectives rather than falling back to a predefined scenario.
    registerScenario(spec);
    const nextWorld = buildScenarioWorld(spec);
    nextWorld.clock = { ...nextWorld.clock, paused: false };
    useSimStore.setState({
      world: nextWorld,
      selectedAircraftId: nextWorld.aircraft[0]?.id ?? null,
      focusAircraftId: nextWorld.aircraft[0]?.id ?? null,
      selectedRunwayId: c.runwayId,
      activeModule: 'scenarios',
      notice: `Custom scenario loaded: ${c.name}`,
    });
  };

  const saveCustom = () => {
    if (!draft.name.trim()) return;
    setCustom((prev) => [...prev, { ...draft, id: `CUS-${Date.now()}` }]);
  };

  const replayEvents = useMemo(() => {
    if (!replayFrame) return [];
    return world.events.filter((e) => Math.abs(e.t - replayFrame.t) < 2).slice(-6);
  }, [replayFrame, world.events]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="kicker">Scenario Manager</div>
          <h1 className="mt-1 text-lg font-semibold tracking-tight text-white">Build, run and replay scenarios</h1>
          <p className="text-[11px] text-slate-500">
            Ten predefined operations plus custom scenarios, with live objective evaluation and replay.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button className="btn btn-sm" onClick={() => setPaused(!world.clock.paused)}>
            {world.clock.paused ? 'Resume' : 'Pause'}
          </button>
          <button className="btn btn-sm btn-primary" onClick={finishScenario} disabled={!world.scenario}>
            Evaluate current scenario
          </button>
        </div>
      </div>

      {world.scenario && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Panel
            title={`Active scenario · ${activeScenario?.name ?? world.scenario.scenarioId}`}
            subtitle={`${world.airportId} · ${world.scenario.objectives.length} objectives · sim ${formatSimTime(world.clock.time)}`}
            actions={
              <button
                className="btn btn-sm"
                onClick={() =>
                  openReport({
                    title: `Scenario report — ${activeScenario?.name ?? world.scenario?.scenarioId}`,
                    airport,
                    world,
                    aircraft: world.aircraft[0] ?? null,
                    type: world.aircraft[0] ? getAircraftType(world.aircraft[0].typeId) : null,
                    weather: world.weather,
                    runwayId: activeScenario?.runwayId ?? airport.runways[0].id,
                    designator: activeScenario?.runwayId?.replace('RWY-', '') ?? airport.runways[0].designator,
                  })
                }
              >
                Export report
              </button>
            }
            noPad
            bodyClassName="p-2"
          >
            <div className="h-[300px]">
              <AirportMap replayFrames={replayFrame?.frames} />
            </div>
          </Panel>

          <div className="space-y-3">
            <Panel
              title="Objectives"
              subtitle={`${objectivesMet}/${objectivesTotal} complete · updating live`}
              actions={<Badge tone={world.scenario.finishedAt === null ? 'cyan' : 'neutral'}>{world.scenario.finishedAt === null ? 'Live' : 'Final'}</Badge>}
            >
              <ProgressBar value={objectivesMet} max={objectivesTotal || 1} tone={objectivesMet === objectivesTotal && objectivesTotal > 0 ? 'green' : 'cyan'} />
              <ul className="mt-2 space-y-1">
                {world.scenario.objectives.map((o) => (
                  <li key={o.id} className="flex items-start gap-2 text-[11px]">
                    <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${o.met ? 'bg-avia-green' : 'bg-slate-600'}`} />
                    <span className={o.met ? 'text-slate-300' : 'text-slate-500'}>{o.label}</span>
                  </li>
                ))}
              </ul>
              {world.scenario.finishedAt === null ? (
                <div className="mt-2 rounded border border-panel-edge bg-navy-900/60 p-2">
                  <div className="mono text-[11px] text-slate-300">
                    Provisional score {world.scenario.score}/100 · {world.scenario.grade}
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                    Objectives are re-checked every simulation step. Press <span className="text-slate-300">Evaluate current scenario</span> to
                    finalise and record the result.
                  </p>
                </div>
              ) : (
                <div className="mt-2 rounded border border-avia-cyan/40 bg-avia-cyan/5 p-2">
                  <div className="mono text-lg font-semibold text-avia-cyan">
                    {world.scenario.score}/100 · {world.scenario.grade}
                  </div>
                  <ul className="mt-1 space-y-0.5">
                    {world.scenario.notes.map((n) => (
                      <li key={n} className="text-[10px] text-slate-400">
                        {n}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Panel>

            <Panel title="Replay" subtitle={`${replayLength} recorded frames`}>
              {replay.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Replay recording begins once the simulation runs. Frames are sampled every two simulated seconds.
                </p>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <button className="btn btn-sm" onClick={() => setPlaying((p) => !p)}>
                      {playing ? 'Pause' : 'Play'}
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        setPlaying(false);
                        setReplayIndex(0);
                      }}
                    >
                      Start
                    </button>
                    <span className="mono ml-auto text-[10px] text-slate-400">
                      {formatSimTime(replay[Math.min(replayIndex, replay.length - 1)].t)}
                    </span>
                  </div>
                  <input
                    type="range"
                    className="mt-2 w-full"
                    min={0}
                    max={replay.length - 1}
                    value={Math.min(replayIndex, replay.length - 1)}
                    onChange={(e) => {
                      setPlaying(false);
                      setReplayIndex(Number(e.target.value));
                    }}
                  />
                  <div className="mt-2 space-y-1">
                    {replayEvents.map((e) => (
                      <div key={e.id} className="text-[10px] text-slate-500">
                        <span className="mono text-slate-600">{formatSimTime(e.t)}</span> {e.message}
                      </div>
                    ))}
                    {replayEvents.length === 0 && (
                      <p className="text-[10px] text-slate-600">No events within this frame window.</p>
                    )}
                  </div>
                </>
              )}
            </Panel>
          </div>
        </div>
      )}

      <Panel title="Predefined scenarios" subtitle="Load a scenario to replace the current simulation state">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {SCENARIOS.map((s) => (
            <div key={s.id} className="flex flex-col rounded border border-panel-edge bg-navy-900/60 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[12px] font-semibold text-slate-100">{s.name}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    <Badge tone="cyan">{s.airportId}</Badge>
                    <Badge tone="blue">{s.typeId.toUpperCase()}</Badge>
                    <Badge tone={s.category === 'Emergency' ? 'red' : s.category === 'Traffic management' ? 'amber' : 'neutral'}>
                      {s.category}
                    </Badge>
                  </div>
                </div>
                <span className="mono text-[10px] text-slate-500">{s.weatherPreset}</span>
              </div>
              <p className="mt-2 flex-1 text-[10.5px] leading-relaxed text-slate-400">{s.description}</p>
              <button className="btn btn-sm btn-primary mt-2" onClick={() => loadScenario(s.id)}>
                Load scenario
              </button>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="Custom scenarios" subtitle={`${custom.length} saved to this browser`} noPad>
          {custom.length === 0 ? (
            <EmptyState
              title="No custom scenarios yet"
              body="Create one on the right: choose an airport, aircraft, weather preset, runway and starting gate."
            />
          ) : (
            <div className="divide-y divide-panel-edge/50">
              {custom.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <div className="text-[11.5px] font-semibold text-slate-100">{c.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {c.airportId} · {c.typeId} · {c.weatherPreset} · {c.departure ? 'Departure' : 'Arrival'} · {c.gateId}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button className="btn btn-sm btn-primary" onClick={() => launchCustom(c)}>
                      Launch
                    </button>
                    <button className="btn btn-sm" onClick={() => setCustom((prev) => prev.filter((x) => x.id !== c.id))}>
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Create custom scenario">
          <div className="space-y-2">
            <label className="block">
              <span className="label">Name</span>
              <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">Airport</span>
              <select
                className="select"
                value={draft.airportId}
                onChange={(e) => {
                  const next = AIRPORTS.find((a) => a.id === e.target.value) ?? AIRPORTS[0];
                  setDraft({
                    ...draft,
                    airportId: next.id,
                    gateId: next.stands[0]?.id ?? '',
                    runwayId: next.runways[0].id,
                  });
                }}
              >
                {AIRPORTS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.icao} · {a.name}
                  </option>
                ))}
              </select>
            </label>
            <SelectField
              label="Aircraft"
              value={draft.typeId}
              options={AIRCRAFT_TYPES.map((t) => ({ value: t.id, label: `${t.manufacturer} ${t.model}` }))}
              onChange={(value) => setDraft({ ...draft, typeId: value })}
            />
            <SelectField
              label="Weather"
              value={draft.weatherPreset}
              options={WEATHER_PRESETS.map((p) => ({ value: p.id, label: p.name }))}
              onChange={(value) => setDraft({ ...draft, weatherPreset: value })}
            />
            <SelectField
              label="Runway"
              value={draft.runwayId}
              options={getAirport(draft.airportId).runways.map((r) => ({ value: r.id, label: `${r.designator}/${r.reciprocal}` }))}
              onChange={(value) => setDraft({ ...draft, runwayId: value })}
            />
            <SelectField
              label="Gate / stand"
              value={draft.gateId}
              options={getAirport(draft.airportId).stands.map((s) => ({ value: s.id, label: s.id }))}
              onChange={(value) => setDraft({ ...draft, gateId: value })}
            />
            <SelectField
              label="Operation"
              value={draft.departure ? 'departure' : 'arrival'}
              options={[
                { value: 'departure', label: 'Departure' },
                { value: 'arrival', label: 'Arrival' },
              ]}
              onChange={(value) => setDraft({ ...draft, departure: value === 'departure' })}
            />
            <button className="btn btn-primary w-full" onClick={saveCustom}>
              Save scenario
            </button>
            <button className="btn w-full" onClick={() => launchCustom({ ...draft, id: `CUS-${Date.now()}` })}>
              Launch without saving
            </button>
          </div>
        </Panel>
      </div>

      <Panel title="Scenario engine" subtitle="Deterministic, rules-based, no machine learning">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <div className="kicker mb-1">Simulation</div>
            <DataRow label="Timestep" value="100 ms fixed" />
            <DataRow label="State model" value="Single shared world" />
            <DataRow label="Replay sampling" value="every 2 s" />
          </div>
          <div>
            <div className="kicker mb-1">Evaluation</div>
            <DataRow label="Objectives" value="Rule-based" />
            <DataRow label="Conflicts" value={`${world.stats.conflictsDetected}`} />
            <DataRow label="Grade scale" value="A–E" />
          </div>
          <div>
            <div className="kicker mb-1">Persistence</div>
            <DataRow label="Custom scenarios" value="localStorage" />
            <DataRow label="Reports" value="Session" />
            <DataRow label="Schedules" value="localStorage" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button className="btn btn-sm" onClick={() => setModule('taxisim')}>
            Open TaxiSim
          </button>
          <button className="btn btn-sm" onClick={() => setModule('flightdeck')}>
            Open FlightDeck
          </button>
          <button className="btn btn-sm" onClick={() => setModule('runwayiq')}>
            Open RunwayIQ
          </button>
        </div>
      </Panel>

      <div className="text-[10px] text-slate-600">
        Active runway set: {runwayEnds(airport).map((e) => e.designator).join(', ')}
      </div>
    </div>
  );
}
