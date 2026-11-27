import { describe, expect, it } from 'vitest';
import { buildScenarioWorld, getScenario, refreshScenario, registerScenario } from './scenarios';
import { stepWorld } from './engine';
import { FIXED_DT } from './clock';

function run(world: ReturnType<typeof buildScenarioWorld>, steps: number, predicate?: (w: typeof world) => boolean) {
  let w = world;
  for (let i = 0; i < steps; i++) {
    w = stepWorld(w, FIXED_DT);
    if (predicate && predicate(w)) break;
  }
  return w;
}

describe('scenario objectives', () => {
  it('updates objectives live as the aircraft progresses', () => {
    const spec = getScenario('normal-ops');
    let world = buildScenarioWorld(spec);
    world.clock = { ...world.clock, paused: false };

    expect(world.scenario?.objectives.find((o) => o.id === 'taxi-hold')?.met).toBe(false);

    world = run(world, 12000, (w) => w.aircraft[0]?.phase === 'holding');
    world = refreshScenario(world);

    expect(world.aircraft[0].phase).toBe('holding');
    expect(world.scenario?.objectives.find((o) => o.id === 'taxi-hold')?.met).toBe(true);
    expect(world.scenario?.finishedAt).toBeNull();
    expect(world.scenario?.score).toBeGreaterThan(0);
  });

  it('does not overwrite a finished evaluation', () => {
    let world = buildScenarioWorld(getScenario('normal-ops'));
    world.clock = { ...world.clock, paused: false };
    if (world.scenario) {
      world.scenario = {
        ...world.scenario,
        finishedAt: 12,
        score: 66,
        grade: 'D',
        objectives: world.scenario.objectives.map((o) => ({ ...o, met: false })),
      };
    }
    const refreshed = refreshScenario(world);
    expect(refreshed).toBe(world);
    expect(refreshed.scenario?.score).toBe(66);
    expect(refreshed.scenario?.objectives.every((o) => !o.met)).toBe(true);
  });

  it('registers custom scenarios so they are not scored against a predefined one', () => {
    const custom = {
      ...getScenario('normal-ops'),
      id: 'CUS-TEST',
      name: 'Custom test',
      objectives: [{ id: 'no-conflicts', label: 'No conflicts' }],
    };
    registerScenario(custom);
    expect(getScenario('CUS-TEST').name).toBe('Custom test');
    expect(getScenario('CUS-TEST').objectives).toHaveLength(1);
  });
});

describe('scenario emergencies', () => {
  it('arms the arrival emergency and applies it on the approach', () => {
    const spec = getScenario('emergency-landing');
    expect(spec.emergency).toBe('hydraulic-failure');

    let world = buildScenarioWorld(spec);
    world.clock = { ...world.clock, paused: false };
    expect(world.pendingTriggers).toHaveLength(1);

    world = run(world, 80); // 8 simulated seconds, past the 5 s delay
    const aircraft = world.aircraft[0];

    expect(world.pendingTriggers).toHaveLength(0);
    expect(aircraft.systems.failures).toContain('hydraulic-failure');
    // Phase is preserved so the approach and glideslope keep working.
    expect(aircraft.phase).toBe('approach');
    expect(world.events.some((e) => e.message.includes('hydraulic failure declared'))).toBe(true);
  });

  it('defers a departure emergency until the aircraft is airborne', () => {
    const spec = getScenario('engine-failure');
    const world = buildScenarioWorld(spec);
    expect(world.pendingTriggers[0].timing).toBe('after-takeoff');
    expect(world.pendingTriggers[0].atSec).toBe(spec.initialDelaySec);
  });
});
