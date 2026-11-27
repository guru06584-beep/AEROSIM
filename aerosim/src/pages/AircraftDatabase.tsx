import { useState } from 'react';
import { AIRCRAFT_TYPES, getAircraftType } from '../data/aircraft';
import { useSimStore } from '../store/useSimStore';
import { getAirport } from '../data/airports';
import { Badge, DataRow, Panel, Stat } from '../components/ui';

export default function AircraftDatabase() {
  const [selectedId, setSelectedId] = useState(AIRCRAFT_TYPES[0].id);
  const [filter, setFilter] = useState<'all' | 'narrowbody' | 'widebody' | 'heavy'>('all');
  const spawn = useSimStore((s) => s.spawn);
  const setModule = useSimStore((s) => s.setModule);
  const setRunwayIQ = useSimStore((s) => s.setRunwayIQ);
  const world = useSimStore((s) => s.world);
  const airport = getAirport(world.airportId);
  const type = getAircraftType(selectedId);
  const list = AIRCRAFT_TYPES.filter((a) => filter === 'all' || a.category === filter);

  const compatible = airport.stands.filter((s) => s.maxWingspanM >= type.wingspanM);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="kicker">Aircraft Database · shared fleet records</div>
          <h1 className="mt-1 text-lg font-semibold tracking-tight text-white">Reference aircraft</h1>
          <p className="text-[11px] text-slate-500">
            One record per type, used by TaxiSim, RunwayIQ and FlightDeck Challenge.
          </p>
        </div>
        <div className="flex gap-1 rounded border border-panel-edge p-0.5">
          {(['all', 'narrowbody', 'widebody', 'heavy'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded px-2.5 py-1 text-[10.5px] font-semibold capitalize ${
                filter === f ? 'bg-avia-blue/20 text-avia-cyan' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Panel title="Fleet" subtitle={`${list.length} aircraft types`} noPad>
          <div className="divide-y divide-panel-edge/50">
            {list.map((a) => {
              const active = world.aircraft.filter((x) => x.typeId === a.id).length;
              return (
                <button
                  key={a.id}
                  onClick={() => setSelectedId(a.id)}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-left transition hover:bg-navy-800/60 ${
                    selectedId === a.id ? 'bg-avia-blue/10' : ''
                  }`}
                >
                  <div className="w-24 shrink-0">
                    <div className="mono text-[12px] font-semibold text-slate-100">{a.icaoType}</div>
                    <div className="text-[9.5px] uppercase tracking-wider text-slate-500">{a.category}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] text-slate-200">
                      {a.manufacturer} {a.model}
                    </div>
                    <div className="truncate text-[10px] text-slate-500">
                      {a.engines.count} × {a.engines.model} · {a.engines.maxThrustKN} kN
                    </div>
                  </div>
                  <div className="hidden w-24 text-right sm:block">
                    <div className="mono text-[11px] text-slate-300">{a.mtowKg.toLocaleString()}</div>
                    <div className="text-[9px] uppercase tracking-wider text-slate-600">MTOW kg</div>
                  </div>
                  <div className="hidden w-16 text-right md:block">
                    <div className="mono text-[11px] text-slate-300">{a.wingspanM}</div>
                    <div className="text-[9px] uppercase tracking-wider text-slate-600">span m</div>
                  </div>
                  {active > 0 && <Badge tone="cyan">{active} live</Badge>}
                </button>
              );
            })}
          </div>
        </Panel>

        <div className="space-y-3">
          <Panel title={`${type.manufacturer} ${type.model}`} subtitle={type.icaoType}>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="MTOW" value={type.mtowKg.toLocaleString()} unit="kg" size="sm" tone="cyan" />
              <Stat label="MLW" value={type.mlwKg.toLocaleString()} unit="kg" size="sm" />
              <Stat label="OEW" value={type.oewKg.toLocaleString()} unit="kg" size="sm" />
              <Stat label="MZFW" value={type.mzfwKg.toLocaleString()} unit="kg" size="sm" />
            </div>
            <div className="mt-2">
              <DataRow label="Manufacturer" value={type.manufacturer} />
              <DataRow label="Engines" value={`${type.engines.count} × ${type.engines.model}`} />
              <DataRow label="Rated thrust" value={`${type.engines.maxThrustKN} kN`} />
              <DataRow label="Wing area" value={`${type.wingAreaM2} m²`} />
              <DataRow label="Wingspan" value={`${type.wingspanM} m`} />
              <DataRow label="Length / height" value={`${type.lengthM} / ${type.heightM} m`} />
              <DataRow label="Max fuel" value={`${type.maxFuelKg.toLocaleString()} kg`} />
            </div>
          </Panel>

          <Panel title="Reference speeds & model" subtitle="Simplified, illustrative values">
            <DataRow label="VMO" value={`${type.vmoKt} kt`} />
            <DataRow label="Vr" value={`${type.vrKt} kt`} />
            <DataRow label="Vref / Vapp" value={`${type.vrefKt} / ${type.vappKt} kt`} />
            <DataRow label="CD0" value={type.aero.cd0} />
            <DataRow label="Induced drag factor" value={type.aero.inducedK} />
            <DataRow label="CLα" value={`${type.aero.clAlphaPerDeg} / deg`} />
            <DataRow label="CLmax" value={type.aero.clMax} />
            <DataRow label="Takeoff reference roll" value={`${type.perf.refTakeoffGroundRollM} m`} />
            <DataRow label="Landing reference roll" value={`${type.perf.refLandingGroundRollM} m`} />
          </Panel>

          <Panel title="Runway compatibility">
            <div className="mb-2 text-[10.5px] text-slate-400">
              {compatible.length} of {airport.stands.length} stands at {airport.icao} accept a {type.wingspanM} m wingspan.
            </div>
            <div className="flex flex-wrap gap-1">
              {compatible.slice(0, 24).map((s) => (
                <span key={s.id} className="mono rounded border border-panel-edge bg-navy-900 px-1.5 py-0.5 text-[9.5px] text-slate-400">
                  {s.id}
                </span>
              ))}
            </div>
          </Panel>

          <Panel title="Use this aircraft">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                className="btn btn-sm btn-primary"
                onClick={() => {
                  spawn(type.id, compatible[0]?.id);
                  setModule('taxisim');
                }}
              >
                Spawn in TaxiSim
              </button>
              <button
                className="btn btn-sm"
                onClick={() => {
                  setRunwayIQ({ typeId: type.id });
                  setModule('runwayiq');
                }}
              >
                Set in RunwayIQ
              </button>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">{type.dataNote}</p>
          </Panel>
        </div>
      </div>

      <Panel title="Fleet comparison" subtitle="Published reference figures; performance basis is illustrative" noPad>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left">
            <thead>
              <tr className="text-[9.5px] uppercase tracking-wider text-slate-500">
                <th className="px-3 py-1.5 font-medium">Type</th>
                <th className="px-2 py-1.5 font-medium">Category</th>
                <th className="px-2 py-1.5 text-right font-medium">MTOW</th>
                <th className="px-2 py-1.5 text-right font-medium">MLW</th>
                <th className="px-2 py-1.5 text-right font-medium">Span</th>
                <th className="px-2 py-1.5 text-right font-medium">Wing area</th>
                <th className="px-2 py-1.5 text-right font-medium">Thrust</th>
                <th className="px-2 py-1.5 text-right font-medium">Vref</th>
              </tr>
            </thead>
            <tbody>
              {AIRCRAFT_TYPES.map((a) => (
                <tr
                  key={a.id}
                  className={`border-t border-panel-edge/50 text-[11px] ${a.id === selectedId ? 'bg-avia-blue/5' : ''}`}
                >
                  <td className="mono px-3 py-1.5 text-slate-100">{a.icaoType}</td>
                  <td className="px-2 py-1.5 text-slate-400">{a.category}</td>
                  <td className="mono px-2 py-1.5 text-right text-slate-300">{a.mtowKg.toLocaleString()}</td>
                  <td className="mono px-2 py-1.5 text-right text-slate-300">{a.mlwKg.toLocaleString()}</td>
                  <td className="mono px-2 py-1.5 text-right text-slate-300">{a.wingspanM}</td>
                  <td className="mono px-2 py-1.5 text-right text-slate-300">{a.wingAreaM2}</td>
                  <td className="mono px-2 py-1.5 text-right text-slate-300">{a.engines.maxThrustKN} kN × {a.engines.count}</td>
                  <td className="mono px-2 py-1.5 text-right text-slate-300">{a.vrefKt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
