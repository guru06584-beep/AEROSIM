import { AIRPORTS } from '../data/airports';
import { useSimStore } from '../store/useSimStore';
import { Badge, DataRow, Panel, Stat } from '../components/ui';

export default function AirportDatabase() {
  const world = useSimStore((s) => s.world);
  const setAirport = useSimStore((s) => s.setAirport);
  const selected = AIRPORTS.find((a) => a.id === world.airportId) ?? AIRPORTS[0];

  return (
    <div className="space-y-3">
      <div>
        <div className="kicker">Airport Database</div>
        <h1 className="mt-1 text-lg font-semibold tracking-tight text-white">Airport reference data</h1>
        <p className="text-[11px] text-slate-500">
          Runway data is published reference material. Taxiway, apron and terminal geometry is generated and clearly
          labelled as illustrative.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
        {AIRPORTS.map((a) => {
          const active = a.id === world.airportId;
          return (
            <button
              key={a.id}
              onClick={() => setAirport(a.id)}
              className={`rounded border p-2.5 text-left transition ${
                active
                  ? 'border-avia-cyan/50 bg-avia-cyan/5'
                  : 'border-panel-edge bg-navy-900/60 hover:border-avia-blue/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="mono text-[12px] font-bold text-slate-100">{a.icao}</span>
                {active ? <Badge tone="cyan">Active</Badge> : <span className="mono text-[10px] text-slate-500">{a.iata}</span>}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-300">{a.name}</div>
              <div className="text-[10px] text-slate-500">
                {a.city} · {a.elevationFt} ft
              </div>
              <div className="mt-1.5 flex gap-2 text-[10px] text-slate-500">
                <span>{a.runways.length} RWY</span>
                <span>{a.stands.length} stands</span>
                <span>{a.taxiEdges.length} seg</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3">
          <Panel title={`${selected.icao} · ${selected.name}`} subtitle={`${selected.city}, ${selected.country}`} noPad>
            <div className="grid grid-cols-2 gap-4 border-b border-panel-edge p-3 md:grid-cols-6">
              <Stat label="Elevation" value={selected.elevationFt} unit="ft" size="sm" />
              <Stat label="Runways" value={selected.runways.length} size="sm" />
              <Stat label="Terminals" value={selected.terminals.length} size="sm" />
              <Stat label="Stands" value={selected.stands.length} size="sm" />
              <Stat label="Taxiway segments" value={selected.taxiEdges.length} size="sm" />
              <Stat label="Holding points" value={selected.taxiNodes.filter((n) => n.kind === 'holding').length} size="sm" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="text-[9.5px] uppercase tracking-wider text-slate-500">
                    <th className="px-3 py-1.5 font-medium">Designation</th>
                    <th className="px-2 py-1.5 text-right font-medium">Heading</th>
                    <th className="px-2 py-1.5 text-right font-medium">Length</th>
                    <th className="px-2 py-1.5 text-right font-medium">Width</th>
                    <th className="px-2 py-1.5 text-right font-medium">Elevation</th>
                    <th className="px-2 py-1.5 font-medium">Surface</th>
                    <th className="px-2 py-1.5 font-medium">Approach</th>
                    <th className="px-2 py-1.5 font-medium">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.runways.map((r) => (
                    <tr key={r.id} className="border-t border-panel-edge/50 text-[11px]">
                      <td className="mono px-3 py-1.5 font-semibold text-slate-100">
                        {r.designator}/{r.reciprocal}
                      </td>
                      <td className="mono px-2 py-1.5 text-right text-slate-300">{r.headingDeg.toFixed(0)}°</td>
                      <td className="mono px-2 py-1.5 text-right text-slate-300">{r.lengthM} m</td>
                      <td className="mono px-2 py-1.5 text-right text-slate-300">{r.widthM} m</td>
                      <td className="mono px-2 py-1.5 text-right text-slate-300">{r.elevationFt} ft</td>
                      <td className="px-2 py-1.5 text-slate-400">{r.surface}</td>
                      <td className="px-2 py-1.5 text-slate-400">{r.ils ? 'ILS' : 'Visual'}</td>
                      <td className="px-2 py-1.5">
                        <Badge tone={r.dataQuality === 'reference' ? 'green' : 'amber'}>{r.dataQuality}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-panel-edge p-3">
              <div className="kicker mb-1">Terminals</div>
              <div className="flex flex-wrap gap-1.5">
                {selected.terminals.map((t) => (
                  <span key={t.id} className="rounded border border-panel-edge bg-navy-900 px-2 py-1 text-[10.5px] text-slate-300">
                    {t.name} · {t.stands} stands
                  </span>
                ))}
              </div>
            </div>
          </Panel>

          <Panel title="Infrastructure types" subtitle="Represented for every airport">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="kicker mb-1 text-avia-cyan">Airside</div>
                <DataRow label="Runways" value={selected.runways.length} />
                <DataRow label="Taxiways" value={new Set(selected.taxiEdges.map((e) => e.name)).size} />
                <DataRow label="Taxiway intersections" value={selected.taxiNodes.filter((n) => n.kind === 'intersection').length} />
                <DataRow label="Holding points" value={selected.taxiNodes.filter((n) => n.kind === 'holding').length} />
                <DataRow label="Rapid exit points" value={selected.taxiNodes.filter((n) => n.kind === 'runway-entry').length} />
                <DataRow label="Aircraft stands" value={selected.stands.length} />
                <DataRow label="Aprons / pavements" value={selected.pavements.length} />
                <DataRow label="Hangars & maintenance" value={selected.buildings.filter((b) => b.kind === 'hangar' || b.kind === 'maintenance').length} />
              </div>
              <div>
                <div className="kicker mb-1 text-avia-cyan">Landside</div>
                <DataRow label="Passenger terminals" value={selected.buildings.filter((b) => b.kind === 'terminal').length} />
                <DataRow label="Terminal entrances" value={`${selected.terminals.length} × 4`} />
                <DataRow label="Check-in areas" value={`${selected.terminals.length}`} />
                <DataRow label="Baggage facilities" value={`${selected.terminals.length}`} />
                <DataRow label="Passenger boarding bridges" value={selected.stands.filter((s) => !s.remote).length} />
                <DataRow label="Airport roads" value="Illustrative perimeter roads" />
                <DataRow label="Parking facilities" value="Illustrative landside blocks" />
              </div>
            </div>
          </Panel>
        </div>

        <div className="space-y-3">
          <Panel title="Airport record">
            <DataRow label="ICAO" value={selected.icao} />
            <DataRow label="IATA" value={selected.iata} />
            <DataRow label="Latitude" value={`${selected.lat.toFixed(4)}°`} />
            <DataRow label="Longitude" value={`${selected.lon.toFixed(4)}°`} />
            <DataRow label="Elevation" value={`${selected.elevationFt} ft`} />
            <DataRow label="Magnetic variation" value={`${selected.magVarDeg}°`} />
            <DataRow label="Layout extent" value={`${((selected.bounds.maxX - selected.bounds.minX) / 1000).toFixed(1)} × ${((selected.bounds.maxY - selected.bounds.minY) / 1000).toFixed(1)} km`} />
          </Panel>

          <Panel title="Data quality" subtitle="Read before using any figure operationally">
            <div className="space-y-2 text-[10.5px] leading-relaxed text-slate-400">
              <p>
                <span className="text-avia-green">Reference:</span> runway designators, true headings, lengths, widths
                and elevations are published airport data.
              </p>
              <p>
                <span className="text-avia-amber">Illustrative:</span> taxiway centrelines, apron layouts, terminal
                footprints and stand positions are generated from the runway geometry for simulation purposes.
              </p>
              <p className="rounded border border-avia-amber/30 bg-avia-amber/5 p-2 text-amber-200/80">
                {selected.dataNote}
              </p>
            </div>
          </Panel>

          <Panel title="Switch simulation">
            <button className="btn btn-primary w-full" onClick={() => setAirport(selected.id)}>
              {selected.id === world.airportId ? 'Reload this airport' : `Load ${selected.icao} into the simulation`}
            </button>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
              Switching airport resets aircraft and runway status. Weather is preserved across airports.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
