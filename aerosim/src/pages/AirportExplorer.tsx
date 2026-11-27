import { useMemo, useState } from 'react';
import { useSimStore } from '../store/useSimStore';
import { getAirport } from '../data/airports';
import { AirportMap } from '../components/AirportMap';
import { Airport3D } from '../components/Airport3D';
import { Badge, DataRow, EmptyState, Panel, Stat } from '../components/ui';
import { v } from '../algorithms/geometry';

export default function AirportExplorer() {
  const world = useSimStore((s) => s.world);
  const selectedRunwayId = useSimStore((s) => s.selectedRunwayId);
  const selectedNodeId = useSimStore((s) => s.selectedNodeId);
  const selectedEdgeId = useSimStore((s) => s.selectedEdgeId);
  const selectedStandId = useSimStore((s) => s.selectedStandId);
  const selectedBuildingId = useSimStore((s) => s.selectedBuildingId);
  const selectRunway = useSimStore((s) => s.selectRunway);
  const selectStand = useSimStore((s) => s.selectStand);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const airport = getAirport(world.airportId);

  const runway = airport.runways.find((r) => r.id === selectedRunwayId) ?? null;
  const node = airport.taxiNodes.find((n) => n.id === selectedNodeId) ?? null;
  const edge = airport.taxiEdges.find((e) => e.id === selectedEdgeId) ?? null;
  const stand = airport.stands.find((s) => s.id === selectedStandId) ?? null;
  const building = airport.buildings.find((b) => b.id === selectedBuildingId) ?? null;

  const edgeConnections = useMemo(() => {
    if (!node) return [];
    const connected = airport.taxiEdges.filter((e) => e.from === node.id || e.to === node.id);
    return connected.slice(0, 8);
  }, [airport, node]);

  const taxiwayNames = useMemo(() => {
    const groups = new Map<string, { name: string; edges: number; closed: number }>();
    for (const e of airport.taxiEdges) {
      const g = groups.get(e.name) ?? { name: e.name, edges: 0, closed: 0 };
      g.edges += 1;
      if (world.closedEdges.includes(e.id)) g.closed += 1;
      groups.set(e.name, g);
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [airport, world.closedEdges]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="kicker">Airport Explorer · digital twin</div>
          <h1 className="mt-1 text-lg font-semibold tracking-tight text-white">{airport.name}</h1>
          <p className="text-[11px] text-slate-500">
            {airport.icao} / {airport.iata} · {airport.runways.length} runways · {airport.taxiEdges.length} taxiway
            segments · {airport.stands.length} stands
          </p>
        </div>
        <div className="flex items-center gap-1 rounded border border-panel-edge p-0.5">
          <button
            onClick={() => setView('2d')}
            className={`rounded px-3 py-1 text-[11px] font-semibold ${
              view === '2d' ? 'bg-avia-blue/20 text-avia-cyan' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            2D operational map
          </button>
          <button
            onClick={() => setView('3d')}
            className={`rounded px-3 py-1 text-[11px] font-semibold ${
              view === '3d' ? 'bg-avia-blue/20 text-avia-cyan' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            3D visualisation
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          title={view === '2d' ? '2D movement area' : '3D airport environment'}
          subtitle="Runways, taxiways, holding points, stands, aprons, terminals and hangars"
          noPad
          bodyClassName="p-2"
        >
          <div className="h-[calc(100vh-260px)] min-h-[460px]">
            {view === '2d' ? <AirportMap /> : <Airport3D />}
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="Runways" noPad>
            <div className="divide-y divide-panel-edge/60">
              {airport.runways.map((r) => (
                <button
                  key={r.id}
                  onClick={() => selectRunway(r.id)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left transition hover:bg-navy-800/60 ${
                    selectedRunwayId === r.id ? 'bg-avia-blue/10' : ''
                  }`}
                >
                  <div>
                    <div className="mono text-[12px] font-semibold text-slate-100">
                      {r.designator}/{r.reciprocal}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {r.lengthM} × {r.widthM} m · {r.surface}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="mono text-[11px] text-slate-300">{r.headingDeg.toString().padStart(3, '0')}°</div>
                    <div className="text-[9.5px] text-slate-500">{r.ils ? 'ILS' : 'Visual'}</div>
                  </div>
                </button>
              ))}
            </div>
          </Panel>

          <Panel title="Inspector">
            {!runway && !node && !edge && !stand && !building && (
              <EmptyState
                title="Nothing selected"
                body="Click a runway, taxiway, stand, or building on the map to inspect its infrastructure record."
              />
            )}

            {runway && (
              <div className="space-y-1">
                <div className="mb-2 flex items-center justify-between">
                  <span className="mono text-sm font-bold text-white">Runway {runway.designator}</span>
                  <Badge tone={runway.dataQuality === 'reference' ? 'green' : 'amber'}>
                    {runway.dataQuality === 'reference' ? 'Reference data' : 'Illustrative'}
                  </Badge>
                </div>
                <DataRow label="Reciprocal" value={runway.reciprocal} />
                <DataRow label="True heading" value={`${runway.headingDeg.toFixed(0)}°`} />
                <DataRow label="Length" value={`${runway.lengthM} m`} />
                <DataRow label="Width" value={`${runway.widthM} m`} />
                <DataRow label="Elevation" value={`${runway.elevationFt} ft`} />
                <DataRow label="Surface" value={runway.surface} />
                <DataRow label="Slope" value={`${runway.slopePercent.toFixed(1)}%`} />
                <DataRow label="ILS" value={runway.ils ? 'Equipped' : 'Not fitted'} />
                <DataRow label="Operating directions" value={`${runway.designator} / ${runway.reciprocal}`} />
                <DataRow
                  label="Status"
                  value={
                    world.runwayStatus.find((s) => s.runwayId === runway.id)?.closed ? 'Closed' : 'Available'
                  }
                  tone={world.runwayStatus.find((s) => s.runwayId === runway.id)?.closed ? 'red' : 'green'}
                />
              </div>
            )}

            {node && (
              <div className="space-y-1">
                <div className="mb-2 flex items-center justify-between">
                  <span className="mono text-sm font-bold text-white">{node.label ?? node.id}</span>
                  <Badge tone="cyan">{node.kind.replace('-', ' ')}</Badge>
                </div>
                <DataRow label="Node ID" value={node.id} />
                <DataRow label="Position" value={`${node.x.toFixed(0)}, ${node.y.toFixed(0)} m`} />
                <DataRow label="Connections" value={edgeConnections.length} />
                {edgeConnections.map((e) => (
                  <DataRow
                    key={e.id}
                    label={`→ ${e.name}`}
                    value={`${e.lengthM.toFixed(0)} m${e.crossesRunways.length ? ' · crosses runway' : ''}`}
                  />
                ))}
              </div>
            )}

            {edge && (
              <div className="space-y-1">
                <div className="mb-2 flex items-center justify-between">
                  <span className="mono text-sm font-bold text-white">Taxiway {edge.name}</span>
                  <Badge tone={world.closedEdges.includes(edge.id) ? 'red' : 'green'}>
                    {world.closedEdges.includes(edge.id) ? 'Closed' : 'Open'}
                  </Badge>
                </div>
                <DataRow label="Segment" value={edge.id} />
                <DataRow label="Length" value={`${edge.lengthM.toFixed(0)} m`} />
                <DataRow label="Width" value={`${edge.widthM} m`} />
                <DataRow label="Type" value={edge.kind} />
                <DataRow
                  label="Crosses"
                  value={edge.crossesRunways.length ? edge.crossesRunways.join(', ') : 'No runway'}
                  tone={edge.crossesRunways.length ? 'amber' : undefined}
                />
                <DataRow label="From" value={nodeLabel(airport, edge.from)} />
                <DataRow label="To" value={nodeLabel(airport, edge.to)} />
              </div>
            )}

            {stand && (
              <div className="space-y-1">
                <div className="mb-2 flex items-center justify-between">
                  <span className="mono text-sm font-bold text-white">Stand {stand.id}</span>
                  <Badge tone="blue">{stand.category}</Badge>
                </div>
                <DataRow label="Terminal" value={stand.terminalId} />
                <DataRow label="Max wingspan" value={`${stand.maxWingspanM} m`} />
                <DataRow label="Position" value={`${stand.x.toFixed(0)}, ${stand.y.toFixed(0)} m`} />
                <DataRow label="Heading" value={`${stand.headingDeg.toFixed(0)}°`} />
                <DataRow label="Type" value={stand.remote ? 'Remote / cargo' : 'Contact stand'} />
                <DataRow
                  label="Aircraft compatibility"
                  value={
                    stand.maxWingspanM >= 65
                      ? 'Up to A350-1000 / 777-300ER'
                      : stand.maxWingspanM >= 52
                        ? 'Up to 787-9 / A330'
                        : 'Narrowbody only'
                  }
                />
                <div className="mt-2 flex gap-1.5">
                  <button
                    className="btn btn-sm btn-primary flex-1"
                    onClick={() => useSimStore.getState().spawn('a320neo', stand.id)}
                  >
                    Place A320neo here
                  </button>
                </div>
              </div>
            )}

            {building && (
              <div className="space-y-1">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-bold text-white">{building.name}</span>
                  <Badge tone="violet">{building.kind}</Badge>
                </div>
                <DataRow label="Facility ID" value={building.id} />
                <DataRow label="Footprint" value={`${polygonArea(building.polygon).toFixed(0)} m²`} />
                <DataRow label="Data quality" value={building.dataQuality} />
                <p className="pt-2 text-[10px] leading-relaxed text-slate-500">
                  Landside and maintenance facilities are represented as illustrative volumes positioned relative to
                  the runway geometry.
                </p>
              </div>
            )}
          </Panel>

          <Panel title="Airside infrastructure" subtitle="Counts from the shared airport record">
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Runways" value={airport.runways.length} size="sm" />
              <Stat label="Taxiways" value={taxiwayNames.length} size="sm" tone="cyan" />
              <Stat label="Holding points" value={airport.taxiNodes.filter((n) => n.kind === 'holding').length} size="sm" tone="amber" />
              <Stat label="Stands" value={airport.stands.length} size="sm" />
              <Stat label="Terminals" value={airport.terminals.length} size="sm" />
              <Stat label="Buildings" value={airport.buildings.length} size="sm" />
            </div>
            <div className="mt-3 flex flex-wrap gap-1">
              {taxiwayNames.slice(0, 18).map((t) => (
                <span
                  key={t.name}
                  className={`mono rounded border px-1.5 py-0.5 text-[9.5px] ${
                    t.closed > 0
                      ? 'border-avia-red/40 bg-avia-red/10 text-avia-red'
                      : 'border-panel-edge bg-navy-900 text-slate-400'
                  }`}
                >
                  {t.name}
                </span>
              ))}
            </div>
          </Panel>

          <div className="rounded border border-avia-amber/30 bg-avia-amber/5 p-3 text-[10px] leading-relaxed text-amber-200/80">
            <div className="mb-1 font-semibold uppercase tracking-wider text-avia-amber">Data provenance</div>
            {airport.dataNote}
          </div>
        </div>
      </div>

      <Panel title="Terminals" subtitle="Stand allocation and passenger facilities">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {airport.terminals.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                const first = airport.stands.find((s) => s.terminalId === t.id);
                if (first) selectStand(first.id);
              }}
              className="rounded border border-panel-edge bg-navy-900/60 p-2.5 text-left transition hover:border-avia-blue/50"
            >
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-slate-100">{t.name}</span>
                <span className="mono text-[10px] text-slate-500">{t.stands} stands</span>
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                {airport.stands.filter((s) => s.terminalId === t.id && !s.remote).length} contact ·{' '}
                {airport.stands.filter((s) => s.terminalId === t.id && s.remote).length} remote
              </div>
            </button>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function nodeLabel(airport: ReturnType<typeof getAirport>, id: string): string {
  const n = airport.taxiNodes.find((x) => x.id === id);
  if (!n) return id;
  return `${n.label ?? n.kind} (${v.dist(n, { x: n.x, y: n.y }) === 0 ? `${Math.round(n.x)},${Math.round(n.y)}` : ''})`;
}

function polygonArea(poly: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    area += poly[i].x * poly[j].y - poly[j].x * poly[i].y;
  }
  return Math.abs(area / 2);
}
