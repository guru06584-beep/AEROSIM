import { describe, expect, it } from 'vitest';
import {
  assignRouteToRunway,
  createWorld,
  deriveAirportStatus,
  detectConflicts,
  lineUpAircraft,
  setupApproach,
  spawnAircraft,
  stepWorld,
  toggleEdgeClosure,
  type World,
} from './engine';
import { FIXED_DT } from './clock';

function run(world: World, steps: number, predicate?: (w: World) => boolean): World {
  let w = world;
  for (let i = 0; i < steps; i++) {
    w = stepWorld(w, FIXED_DT);
    if (predicate && predicate(w)) break;
  }
  return w;
}

function baseWorld(): World {
  const world = createWorld('WSSS');
  world.clock = { ...world.clock, paused: false };
  return world;
}

describe('simulation engine', () => {
  it('taxis an aircraft from a stand to the runway holding point', () => {
    let world = baseWorld();
    const spawned = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    world = spawned.world;
    world = assignRouteToRunway(world, spawned.aircraft.id, 'RWY-02C', '02C');

    expect(world.aircraft[0].route).not.toBeNull();
    expect(world.aircraft[0].route!.totalLengthM).toBeGreaterThan(400);

    world = run(world, 12000, (w) => w.aircraft[0].phase === 'holding');

    const aircraft = world.aircraft[0];
    expect(aircraft.phase).toBe('holding');
    expect(world.events.some((e) => e.message.includes('holding short'))).toBe(true);
    expect(aircraft.distanceAlongRouteM).toBeGreaterThan(0);
  });

  it('stops all movement while paused', () => {
    let world = baseWorld();
    const spawned = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    world = assignRouteToRunway(spawned.world, spawned.aircraft.id, 'RWY-02C', '02C');
    world = run(world, 80);
    const before = world.aircraft[0];
    world.clock = { ...world.clock, paused: true };
    const after = stepWorld(world, FIXED_DT);
    expect(after.clock.time).toBe(world.clock.time);
    expect(after.aircraft[0].x).toBe(before.x);
    expect(after.aircraft[0].y).toBe(before.y);
  });

  it('is deterministic for identical inputs', () => {
    const build = () => {
      let world = baseWorld();
      const a = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
      world = assignRouteToRunway(a.world, a.aircraft.id, 'RWY-02C', '02C');
      return run(world, 300);
    };
    const first = build();
    const second = build();
    expect(first.clock.time).toBeCloseTo(second.clock.time, 6);
    expect(first.aircraft[0].x).toBeCloseTo(second.aircraft[0].x, 6);
    expect(first.aircraft[0].y).toBeCloseTo(second.aircraft[0].y, 6);
    expect(first.aircraft[0].routeIndex).toBe(second.aircraft[0].routeIndex);
  });

  it('reroutes around a closed taxiway segment', () => {
    let world = baseWorld();
    const spawned = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    world = assignRouteToRunway(spawned.world, spawned.aircraft.id, 'RWY-02C', '02C');
    const originalRoute = world.aircraft[0].route!;
    const blockedEdge = originalRoute.edgeIds[Math.floor(originalRoute.edgeIds.length * 0.6)];

    world = toggleEdgeClosure(world, blockedEdge);

    expect(world.closedEdges).toContain(blockedEdge);
    const rerouted = world.aircraft[0].route!;
    expect(rerouted.edgeIds).not.toContain(blockedEdge);
    expect(rerouted.totalLengthM).toBeGreaterThan(0);
    expect(world.events.some((e) => e.message.includes('rerouted'))).toBe(true);
  });

  it('prevents two aircraft from occupying the same runway at once', () => {
    let world = baseWorld();
    const first = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    world = assignRouteToRunway(first.world, first.aircraft.id, 'RWY-02C', '02C');
    const second = spawnAircraft(world, { typeId: 'b737-800', standId: 'T3-151' });
    world = assignRouteToRunway(second.world, second.aircraft.id, 'RWY-02C', '02C');

    const lineupOne = lineUpAircraft(world, first.aircraft.id);
    expect(lineupOne.ok).toBe(true);
    world = lineupOne.world;
    expect(world.runwayStatus.find((s) => s.runwayId === 'RWY-02C')?.occupiedBy).toBe(first.aircraft.id);

    const lineupTwo = lineUpAircraft(world, second.aircraft.id);
    expect(lineupTwo.ok).toBe(false);
    expect(world.aircraft.find((a) => a.id === second.aircraft.id)?.phase).not.toBe('lineup');
  });

  it('takes off when thrust is applied and releases the runway', () => {
    let world = baseWorld();
    const spawned = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    world = assignRouteToRunway(spawned.world, spawned.aircraft.id, 'RWY-02C', '02C');
    world = lineUpAircraft(world, spawned.aircraft.id).world;
    world.aircraft = world.aircraft.map((a) =>
      a.id === spawned.aircraft.id
        ? { ...a, controls: { ...a.controls, throttle: 1, flaps: 1, gearDown: true } }
        : a,
    );

    world = run(world, 900, (w) => w.aircraft[0].motion === 'air' && w.aircraft[0].altitudeFt > 100);

    expect(world.aircraft[0].motion).toBe('air');
    expect(world.stats.takeoffs).toBeGreaterThan(0);
    expect(world.aircraft[0].iasKt).toBeGreaterThan(100);
    expect(world.runwayStatus.find((s) => s.runwayId === 'RWY-02C')?.occupiedBy).toBeNull();
  });

  it('flies an approach to touchdown and hands the aircraft back to TaxiSim', () => {
    let world = baseWorld();
    const spawned = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    world = setupApproach(spawned.world, spawned.aircraft.id, 'RWY-02C', '02C');
    expect(world.aircraft[0].phase).toBe('approach');
    expect(world.aircraft[0].altitudeFt).toBeGreaterThan(2000);

    let touchedDown = false;
    world = run(world, 8000, (w) => {
      if (w.aircraft[0].phase === 'rollout') touchedDown = true;
      return w.aircraft[0].phase === 'taxi-in' || w.aircraft[0].phase === 'arrived';
    });

    expect(touchedDown).toBe(true);
    expect(world.aircraft[0].phase === 'taxi-in' || world.aircraft[0].phase === 'arrived').toBe(true);
    expect(world.aircraft[0].route).not.toBeNull();
    expect(world.stats.landings).toBeGreaterThan(0);
  });

  it('detects proximity conflicts between ground aircraft', () => {
    let world = baseWorld();
    const a = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    const b = spawnAircraft(a.world, { typeId: 'b737-800', standId: 'T3-102' });
    world = b.world;
    const target = world.aircraft[0];
    world.aircraft = world.aircraft.map((ac) => ({ ...ac, x: target.x, y: target.y }));
    const conflicts = detectConflicts(world);
    expect(conflicts.length).toBe(1);
    expect(conflicts[0].severity).toBe('severe');
  });

  it('shares one airport state across derived views', () => {
    let world = baseWorld();
    const a = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    world = assignRouteToRunway(a.world, a.aircraft.id, 'RWY-02C', '02C');
    world = run(world, 200);
    const status = deriveAirportStatus(world);
    expect(status.activeAircraft).toBe(1);
    expect(status.taxiing).toBe(1);
    expect(status.runwayClosures).toBe(0);
    expect(world.airportId).toBe('WSSS');
  });

  it('records replay frames that reproduce simulated positions', () => {
    let world = baseWorld();
    const spawned = spawnAircraft(world, { typeId: 'a320neo', standId: 'T3-101' });
    world = assignRouteToRunway(spawned.world, spawned.aircraft.id, 'RWY-02C', '02C');
    world = run(world, 400);
    expect(world.replay.length).toBeGreaterThan(0);
    const last = world.replay[world.replay.length - 1];
    expect(last.frames.length).toBe(1);
    expect(last.frames[0].phase).toBe(world.aircraft[0].phase);
    expect(Math.abs(last.frames[0].x - world.aircraft[0].x)).toBeLessThanOrEqual(
      world.aircraft[0].groundSpeedMs * FIXED_DT * 300 + 5,
    );
  });
});
