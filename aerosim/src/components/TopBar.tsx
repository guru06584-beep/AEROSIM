import { useSimStore } from '../store/useSimStore';
import { AIRPORTS } from '../data/airports';
import { formatClockStamp } from '../simulation/clock';
import { flightCategory } from '../simulation/weather';
import { Icon } from './icons';
import { Badge } from './ui';

const SPEEDS = [0.5, 1, 2, 5, 10];

export function TopBar() {
  const world = useSimStore((s) => s.world);
  const setAirport = useSimStore((s) => s.setAirport);
  const setPaused = useSimStore((s) => s.setPaused);
  const setSpeed = useSimStore((s) => s.setSpeed);
  const resetSimulation = useSimStore((s) => s.resetSimulation);
  const notice = useSimStore((s) => s.notice);
  const notify = useSimStore((s) => s.notify);
  const weather = world.weather;

  return (
    <header className="relative z-20 flex h-[54px] shrink-0 items-center gap-4 border-b border-panel-edge bg-navy-900/95 px-4">
      <div className="flex items-center gap-2">
        <label className="text-[9px] font-semibold uppercase tracking-[0.18em] text-slate-500">Airport</label>
        <select
          className="select max-w-[260px] py-1 text-[11.5px]"
          value={world.airportId}
          onChange={(e) => setAirport(e.target.value)}
        >
          {AIRPORTS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.icao} · {a.name}
            </option>
          ))}
        </select>
      </div>

      <div className="hidden items-center gap-4 border-l border-panel-edge pl-4 lg:flex">
        <div>
          <div className="text-[8.5px] uppercase tracking-[0.16em] text-slate-500">Conditions</div>
          <div className="mono text-[11px] text-slate-200">
            {weather.temperatureC.toFixed(0)}°C · Q{weather.qnhHpa} ·{' '}
            {weather.windDirectionDeg.toString().padStart(3, '0')}°/{weather.windSpeedKt}kt ·{' '}
            {(weather.visibilityM / 1000).toFixed(1)}km
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone={flightCategory(weather) === 'VMC' ? 'green' : flightCategory(weather) === 'MVMC' ? 'amber' : 'red'}>
            {flightCategory(weather)}
          </Badge>
          <Badge tone={weather.runwayCondition === 'dry' ? 'green' : weather.runwayCondition === 'wet' ? 'amber' : 'red'}>
            {weather.runwayCondition}
          </Badge>
        </div>
      </div>

      <div className="ml-auto flex items-center gap-3">
        <div className="hidden text-right sm:block">
          <div className="text-[8.5px] uppercase tracking-[0.16em] text-slate-500">Sim clock</div>
          <div className="mono text-sm font-semibold text-slate-100">{formatClockStamp(world.clock.time)}</div>
        </div>

        <div className="flex items-center overflow-hidden rounded border border-panel-edge">
          <button
            className="grid h-8 w-8 place-items-center border-r border-panel-edge bg-navy-800 text-slate-200 transition hover:bg-navy-750"
            onClick={() => setPaused(!world.clock.paused)}
            title={world.clock.paused ? 'Resume simulation' : 'Pause simulation'}
          >
            <Icon name={world.clock.paused ? 'play' : 'pause'} className="h-3.5 w-3.5" />
          </button>
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              onClick={() => setSpeed(speed)}
              className={`h-8 w-9 border-r border-panel-edge text-[10.5px] font-semibold transition ${
                world.clock.speed === speed
                  ? 'bg-avia-blue/20 text-avia-cyan'
                  : 'bg-navy-800 text-slate-400 hover:bg-navy-750'
              }`}
            >
              {speed}×
            </button>
          ))}
          <button
            className="grid h-8 w-8 place-items-center bg-navy-800 text-slate-400 transition hover:bg-navy-750 hover:text-avia-red"
            onClick={resetSimulation}
            title="Reset simulation"
          >
            <Icon name="reset" className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              world.clock.paused ? 'bg-avia-amber' : 'animate-pulse bg-avia-green'
            }`}
          />
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {world.clock.paused ? 'Standby' : 'Live'}
          </span>
        </div>
      </div>

      {notice && (
        <button
          onClick={() => notify(null)}
          className="absolute left-1/2 top-full z-30 mt-2 -translate-x-1/2 rounded border border-avia-cyan/40 bg-navy-850 px-3 py-1.5 text-[11px] text-avia-cyan shadow-panel"
        >
          {notice}
        </button>
      )}
    </header>
  );
}
