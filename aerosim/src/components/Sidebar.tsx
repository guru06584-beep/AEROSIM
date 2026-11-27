import { useSimStore } from '../store/useSimStore';
import { Icon } from './icons';

const NAV = [
  { id: 'overview', label: 'Overview', icon: 'overview' },
  { id: 'tutorial', label: 'Tutorial', icon: 'tutorial' },
  { id: 'airport', label: 'Airport Explorer', icon: 'airport' },
  { id: 'taxisim', label: 'TaxiSim', icon: 'taxi' },
  { id: 'flightdeck', label: 'FlightDeck Challenge', icon: 'flightdeck' },
  { id: 'runwayiq', label: 'RunwayIQ', icon: 'runway' },
  { id: 'operations', label: 'Flight Operations', icon: 'ops' },
  { id: 'scenarios', label: 'Scenario Manager', icon: 'scenario' },
  { id: 'aircraft', label: 'Aircraft Database', icon: 'aircraft' },
  { id: 'airports', label: 'Airport Database', icon: 'database' },
  { id: 'settings', label: 'Simulation Settings', icon: 'settings' },
];

export function Sidebar() {
  const activeModule = useSimStore((s) => s.activeModule);
  const setModule = useSimStore((s) => s.setModule);
  const world = useSimStore((s) => s.world);
  const aircraftCount = world.aircraft.length;
  const conflicts = world.conflicts.length;

  return (
    <aside className="flex w-[228px] shrink-0 flex-col border-r border-panel-edge bg-navy-950">
      <div className="flex items-center gap-2.5 border-b border-panel-edge px-4 py-3.5">
        <div className="relative grid h-8 w-8 place-items-center rounded border border-avia-cyan/40 bg-avia-cyan/10">
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-avia-cyan" fill="currentColor">
            <path d="M12 2l1.8 6.7L21 12v1.8l-7.2-.8-1 4.2 2.2 1.6v1.4L12 19.2 9 20.2v-1.4l2.2-1.6-1-4.2L3 13.8V12l7.2-3.3z" />
          </svg>
        </div>
        <div>
          <div className="text-[15px] font-bold leading-none tracking-[0.18em] text-white">AEROSIM</div>
          <div className="mt-1 text-[8.5px] font-semibold uppercase tracking-[0.22em] text-slate-500">
            Integrated Ops Platform
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-2">
        <div className="px-2 pb-1 pt-1 text-[9px] font-semibold uppercase tracking-[0.2em] text-slate-600">
          Modules
        </div>
        {NAV.map((item) => (
          <button
            key={item.id}
            onClick={() => setModule(item.id)}
            className={`nav-item w-full text-left ${activeModule === item.id ? 'nav-item-active' : ''}`}
          >
            <Icon name={item.icon} className="h-[15px] w-[15px] shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="border-t border-panel-edge p-3">
        <div className="rounded border border-panel-edge bg-navy-900 p-2.5">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-500">
            <span>Simulation</span>
            <span className={`flex items-center gap-1 ${world.clock.paused ? 'text-avia-amber' : 'text-avia-green'}`}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  world.clock.paused ? 'bg-avia-amber' : 'animate-pulse bg-avia-green'
                }`}
              />
              {world.clock.paused ? 'Paused' : 'Running'}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1 text-center">
            <div>
              <div className="mono text-sm font-semibold text-slate-100">{aircraftCount}</div>
              <div className="text-[8.5px] uppercase tracking-wider text-slate-500">Aircraft</div>
            </div>
            <div>
              <div className={`mono text-sm font-semibold ${conflicts > 0 ? 'text-avia-red' : 'text-slate-100'}`}>
                {conflicts}
              </div>
              <div className="text-[8.5px] uppercase tracking-wider text-slate-500">Conflicts</div>
            </div>
            <div>
              <div className="mono text-sm font-semibold text-slate-100">{world.clock.speed}×</div>
              <div className="text-[8.5px] uppercase tracking-wider text-slate-500">Rate</div>
            </div>
          </div>
        </div>
        <p className="mt-2 text-[9px] leading-relaxed text-slate-600">
          Educational simulation. Not for operational use.
        </p>
      </div>
    </aside>
  );
}
