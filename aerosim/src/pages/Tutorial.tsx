import { useMemo } from 'react';
import { useSimStore } from '../store/useSimStore';
import { usePersistentState } from '../hooks/usePersistentState';
import { Badge, DataRow, Panel, ProgressBar } from '../components/ui';

interface TutorialStep {
  id: string;
  title: string;
  summary: string;
  moduleId: string;
  moduleLabel: string;
  tasks: string[];
}

const STEPS: TutorialStep[] = [
  {
    id: 'orient',
    title: 'Find your way around',
    summary:
      'AEROSIM is one simulation with one shared world. Every module reads and writes the same airport, weather, aircraft and runway state — there are no separate demos.',
    moduleId: 'overview',
    moduleLabel: 'Overview',
    tasks: [
      'Check the active airport, weather and operational status strip.',
      'Note the live aircraft count, taxiing count and conflict number in the sidebar.',
      'Use the top bar to pause the clock and change the simulation rate.',
    ],
  },
  {
    id: 'airfield',
    title: 'Inspect the airfield',
    summary:
      'The Airport Explorer draws the movement area from the shared airport database. Runways, taxiways, holding points, aprons and stands are all clickable.',
    moduleId: 'airport',
    moduleLabel: 'Airport Explorer',
    tasks: [
      'Switch between the 2D operational map and the 3D visualisation.',
      'Drag to pan and scroll to zoom the 2D map.',
      'Click a runway to see its dimensions, heading and wind components.',
      'Click a taxiway segment to see the edge kind, length and closures.',
    ],
  },
  {
    id: 'ground',
    title: 'Move an aircraft on the ground',
    summary:
      'TaxiSim routes aircraft over the taxiway graph with a shortest-path search that honours closures and runway crossings.',
    moduleId: 'taxisim',
    moduleLabel: 'TaxiSim',
    tasks: [
      'Spawn an aircraft at a stand.',
      'Assign a departure runway and set the rate to 10× so the taxi is quick.',
      'Watch the route progress, holding reasons and clearance log.',
      'Line the aircraft up and set takeoff thrust to depart.',
    ],
  },
  {
    id: 'deck',
    title: 'Fly the flight deck',
    summary:
      'FlightDeck Challenge runs the same aircraft through a point-mass flight model. The PFD, ND and engine gauges are driven by the live systems state.',
    moduleId: 'flightdeck',
    moduleLabel: 'FlightDeck Challenge',
    tasks: [
      'Complete the before-start checklist: battery, engines, hydraulics, flaps.',
      'Release the parking brake and set autopilot or autothrottle targets.',
      'Declare an emergency and watch the affected systems degrade.',
      'Clear the failures to recover the aircraft.',
    ],
  },
  {
    id: 'performance',
    title: 'Analyse runway performance',
    summary:
      'RunwayIQ computes wind components, pressure and density altitude, then applies a documented factor-based takeoff and landing distance estimate.',
    moduleId: 'runwayiq',
    moduleLabel: 'RunwayIQ',
    tasks: [
      'Pick an aircraft, runway, weight and flap setting.',
      'Change temperature, wind and runway surface and compare the numbers.',
      'Use the sweep charts to see distance against weight and temperature.',
      'Compare up to three saved scenarios side by side.',
    ],
  },
  {
    id: 'scenarios',
    title: 'Run, score and replay a scenario',
    summary:
      'Scenario Manager loads a predefined or custom operation. Objectives are re-checked continuously while the simulation runs.',
    moduleId: 'scenarios',
    moduleLabel: 'Scenario Manager',
    tasks: [
      'Load a scenario and watch the objective ticks appear without pressing Evaluate.',
      'Use Evaluate to finalise the score and write a report.',
      'Scrub the replay slider to review the recorded track.',
      'Build a custom scenario and launch it immediately.',
    ],
  },
];

export default function Tutorial() {
  const setModule = useSimStore((s) => s.setModule);
  const loadScenario = useSimStore((s) => s.loadScenario);
  const setPaused = useSimStore((s) => s.setPaused);
  const [done, setDone] = usePersistentState<string[]>('aerosim.tutorial.done', []);

  const completed = useMemo(() => STEPS.filter((step) => done.includes(step.id)).length, [done]);
  const toggleStep = (id: string) =>
    setDone((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="kicker">Tutorial</div>
          <h1 className="mt-1 text-lg font-semibold tracking-tight text-white">Learn the platform in six steps</h1>
          <p className="text-[11px] text-slate-500">
            A short guided tour of the shared simulation, from airfield geometry to a scored scenario.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            className="btn btn-sm btn-primary"
            onClick={() => {
              loadScenario('normal-ops');
              setModule('taxisim');
            }}
          >
            Start guided run
          </button>
          <button className="btn btn-sm" onClick={() => setDone([])}>
            Reset progress
          </button>
        </div>
      </div>

      <Panel
        title="Your progress"
        subtitle={`${completed} of ${STEPS.length} steps marked complete`}
        actions={<Badge tone={completed === STEPS.length ? 'green' : 'cyan'}>{completed === STEPS.length ? 'Complete' : 'In progress'}</Badge>}
      >
        <ProgressBar value={completed} max={STEPS.length} tone={completed === STEPS.length ? 'green' : 'cyan'} />
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          The guided run loads the normal operations scenario at Changi and opens TaxiSim with the clock running. Progress is
          stored in this browser, so you can leave and come back.
        </p>
      </Panel>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        {STEPS.map((step, index) => {
          const isDone = done.includes(step.id);
          return (
            <div
              key={step.id}
              className={`flex flex-col rounded border p-3 transition ${
                isDone ? 'border-avia-green/40 bg-avia-green/5' : 'border-panel-edge bg-navy-900/60'
              }`}
            >
              <div className="flex items-start gap-2">
                <span
                  className={`mono grid h-6 w-6 shrink-0 place-items-center rounded border text-[11px] font-semibold ${
                    isDone
                      ? 'border-avia-green/50 bg-avia-green/15 text-avia-green'
                      : 'border-panel-edge bg-navy-800 text-slate-400'
                  }`}
                >
                  {isDone ? '✓' : index + 1}
                </span>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-slate-100">{step.title}</div>
                  <div className="mt-0.5 flex items-center gap-1">
                    <Badge tone={isDone ? 'green' : 'neutral'}>{step.moduleLabel}</Badge>
                  </div>
                </div>
              </div>

              <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">{step.summary}</p>

              <ul className="mt-2 flex-1 space-y-1">
                {step.tasks.map((task) => (
                  <li key={task} className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-slate-400">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-avia-cyan/70" />
                    <span>{task}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex gap-1.5">
                <button className="btn btn-sm btn-primary flex-1" onClick={() => setModule(step.moduleId)}>
                  Open {step.moduleLabel}
                </button>
                <button className="btn btn-sm" onClick={() => toggleStep(step.id)}>
                  {isDone ? 'Undo' : 'Mark done'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Controls and conventions" subtitle="What the buttons and colours mean">
          <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
            <div>
              <div className="kicker mb-1">Map</div>
              <DataRow label="Pan" value="Drag" />
              <DataRow label="Zoom" value="Scroll wheel" />
              <DataRow label="Select" value="Click runway, taxiway, stand or aircraft" />
              <DataRow label="Aircraft icons" value="Rotate with heading" />
            </div>
            <div>
              <div className="kicker mb-1">Simulation</div>
              <DataRow label="Timestep" value="100 ms fixed" />
              <DataRow label="Rates" value="1× / 4× / 10×" />
              <DataRow label="Normal" value="Green" />
              <DataRow label="Caution / warning" value="Amber" />
              <DataRow label="Emergency" value="Red" />
            </div>
          </div>
        </Panel>

        <Panel title="Data honesty" subtitle="What is reference data and what is illustrative">
          <p className="text-[10.5px] leading-relaxed text-slate-400">
            Airport runway headings, lengths, elevations and aircraft type characteristics are reference figures. Taxiway
            centreline geometry, stand positions and apron layouts are generated to be plausible, not surveyed. Every
            airfield is labelled accordingly in the Airport Database.
          </p>
          <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">
            <span className="text-avia-amber">Runway performance is an estimate.</span> RunwayIQ applies wind, pressure
            altitude, temperature, slope, surface condition and flap factors to a base distance. It is an engineering
            teaching model, not certified aircraft performance data, and must not be used for real flight planning.
          </p>
          <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">
            Everything is deterministic: no AI or machine learning is involved. Scenario evaluation and the flight model are
            rule-based and repeatable.
          </p>
        </Panel>
      </div>

      <Panel title="Suggested first session" subtitle="About five minutes">
        <ol className="space-y-1.5">
          {[
            'Load the normal operations scenario and let the aircraft taxi to the holding point.',
            'Line up, set takeoff thrust and watch the departure progress in FlightDeck.',
            'Open RunwayIQ and compare a hot, heavy takeoff with a cold, light one.',
            'Return to Scenario Manager and evaluate; note which objectives were met.',
            'Load the engine failure scenario and handle the emergency.',
          ].map((line, index) => (
            <li key={line} className="flex items-start gap-2 text-[11px] text-slate-400">
              <span className="mono mt-0.5 text-[10px] text-avia-cyan">{index + 1}.</span>
              <span>{line}</span>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            className="btn btn-sm"
            onClick={() => {
              loadScenario('normal-ops');
              setModule('scenarios');
            }}
          >
            Load normal operations
          </button>
          <button
            className="btn btn-sm"
            onClick={() => {
              loadScenario('engine-failure');
              setModule('flightdeck');
              setPaused(false);
            }}
          >
            Try the engine failure
          </button>
          <button className="btn btn-sm" onClick={() => setModule('runwayiq')}>
            Open RunwayIQ
          </button>
        </div>
      </Panel>
    </div>
  );
}
