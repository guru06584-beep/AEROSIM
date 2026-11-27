import { useEffect, useMemo, useRef, useState } from 'react';
import type { Airport, FlightPhase, Vec2 } from '../types';
import { useSimStore } from '../store/useSimStore';
import { getAirport } from '../data/airports';
import { v } from '../algorithms/geometry';

const PHASE_COLOUR: Record<string, string> = {
  parked: '#7d8ba1',
  startup: '#7d8ba1',
  pushback: '#f5a524',
  'taxi-out': '#38e0f0',
  'taxi-in': '#38e0f0',
  holding: '#f5a524',
  lineup: '#f5a524',
  'takeoff-roll': '#f04a55',
  rotation: '#f04a55',
  climb: '#2fd48a',
  cruise: '#2fd48a',
  descent: '#2fd48a',
  approach: '#3f8cff',
  landing: '#3f8cff',
  rollout: '#f5a524',
  arrived: '#7d8ba1',
  emergency: '#f04a55',
};

function planePath(scale: number): string {
  const s = scale;
  return [
    `M 0 ${-1.0 * s}`,
    `L ${0.16 * s} ${-0.28 * s}`,
    `L ${0.95 * s} ${0.3 * s}`,
    `L ${0.95 * s} ${0.46 * s}`,
    `L ${0.18 * s} ${0.28 * s}`,
    `L ${0.16 * s} ${0.72 * s}`,
    `L ${0.42 * s} ${0.92 * s}`,
    `L ${0.42 * s} ${1.0 * s}`,
    `L 0 ${0.86 * s}`,
    `L ${-0.42 * s} ${1.0 * s}`,
    `L ${-0.42 * s} ${0.92 * s}`,
    `L ${-0.16 * s} ${0.72 * s}`,
    `L ${-0.18 * s} ${0.28 * s}`,
    `L ${-0.95 * s} ${0.46 * s}`,
    `L ${-0.95 * s} ${0.3 * s}`,
    `L ${-0.16 * s} ${-0.28 * s}`,
    'Z',
  ].join(' ');
}

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function initialView(airport: Airport): ViewBox {
  const { minX, minY, maxX, maxY } = airport.bounds;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export interface ReplayFrame {
  id: string;
  x: number;
  y: number;
  headingDeg: number;
  phase: FlightPhase;
}

export function AirportMap({
  replayFrames,
  className = '',
  showLegend = true,
  interactive = true,
}: {
  replayFrames?: ReplayFrame[];
  className?: string;
  showLegend?: boolean;
  interactive?: boolean;
}) {
  const world = useSimStore((s) => s.world);
  const selectedAircraftId = useSimStore((s) => s.selectedAircraftId);
  const selectedEdgeId = useSimStore((s) => s.selectedEdgeId);
  const selectedRunwayId = useSimStore((s) => s.selectedRunwayId);
  const selectedStandId = useSimStore((s) => s.selectedStandId);
  const selectedBuildingId = useSimStore((s) => s.selectedBuildingId);
  const selectAircraft = useSimStore((s) => s.selectAircraft);
  const selectRunway = useSimStore((s) => s.selectRunway);
  const selectEdge = useSimStore((s) => s.selectEdge);
  const selectStand = useSimStore((s) => s.selectStand);
  const selectBuilding = useSimStore((s) => s.selectBuilding);

  const airport = getAirport(world.airportId);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [view, setView] = useState<ViewBox>(() => initialView(airport));
  const [drag, setDrag] = useState<{ x: number; y: number; moved: number } | null>(null);

  useEffect(() => {
    setView(initialView(getAirport(world.airportId)));
  }, [world.airportId]);

  // Wheel zoom needs a non-passive native listener to cancel page scrolling.
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !interactive) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width;
      const py = (event.clientY - rect.top) / rect.height;
      setView((current) => {
        const factor = Math.exp(event.deltaY * 0.0012);
        const newW = Math.min(40000, Math.max(500, current.w * factor));
        const newH = current.h * (newW / current.w);
        return {
          x: current.x + (current.w - newW) * px,
          y: current.y + (current.h - newH) * (1 - py),
          w: newW,
          h: newH,
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [interactive]);

  const nodeById = useMemo(() => new Map(airport.taxiNodes.map((n) => [n.id, n])), [airport]);

  const scale = Math.max(7, view.w * 0.0125);
  const labelSize = Math.max(11, view.w * 0.011);
  const runwayLabelSize = Math.max(14, view.w * 0.014);
  const aircraft = world.aircraft;
  const selected = aircraft.find((a) => a.id === selectedAircraftId) ?? null;
  const occupiedEdges = new Set(
    aircraft
      .filter((a) => a.motion === 'ground' && a.currentEdgeId)
      .map((a) => a.currentEdgeId as string),
  );

  const viewBox = `${view.x} ${-(view.y + view.h)} ${view.w} ${view.h}`;

  const staticLayers = useMemo(() => {
    const point = (p: Vec2) => `${p.x},${-p.y}`;
    return (
      <>
        {/* Pavements / aprons */}
        {airport.pavements.map((p) => (
          <polygon
            key={p.id}
            points={p.polygon.map(point).join(' ')}
            fill={p.kind === 'apron' ? '#0f1927' : '#0e1725'}
            stroke="#1a2a42"
            strokeWidth={2}
          />
        ))}

        {/* Taxiway network */}
        {airport.taxiEdges.map((edge) => {
          const a = nodeById.get(edge.from);
          const b = nodeById.get(edge.to);
          if (!a || !b) return null;
          const isRunway = edge.crossesRunways.length > 0;
          const isSelected = selectedEdgeId === edge.id;
          return (
            <g
              key={edge.id}
              onClick={(e) => {
                e.stopPropagation();
                selectEdge(edge.id);
              }}
              className="cursor-pointer"
            >
              <line
                x1={a.x}
                y1={-a.y}
                x2={b.x}
                y2={-b.y}
                stroke={isSelected ? '#38e0f0' : '#0a1220'}
                strokeWidth={edge.widthM + 8}
                strokeLinecap="round"
                opacity={isSelected ? 0.35 : 1}
              />
              <line
                x1={a.x}
                y1={-a.y}
                x2={b.x}
                y2={-b.y}
                stroke={isSelected ? '#38e0f0' : isRunway ? '#3a4a63' : '#243650'}
                strokeWidth={edge.widthM}
                strokeLinecap="butt"
              />
              <line
                x1={a.x}
                y1={-a.y}
                x2={b.x}
                y2={-b.y}
                stroke="#8a7233"
                strokeWidth={1.2}
                strokeDasharray="10 8"
                opacity={0.85}
              />
            </g>
          );
        })}

        {/* Runways */}
        {airport.runways.map((runway) => {
          const length = v.dist(runway.start, runway.end);
          const width = runway.widthM;
          const thresholdBars = Array.from({ length: 6 }, (_, i) => {
            const gap = width / 7;
            const x = -width / 2 + gap * (i + 1) - gap * 0.28;
            return (
              <rect
                key={`t-${i}`}
                x={x}
                y={-56}
                width={gap * 0.56}
                height={44}
                fill="#dbe4f0"
              />
            );
          });
          const stripes = Array.from({ length: Math.floor(length / 120) }, (_, i) => (
            <rect
              key={`c-${i}`}
              x={-1.4}
              y={-100 - i * 120}
              width={2.8}
              height={60}
              fill="#c9d4e3"
              opacity={0.75}
            />
          ));
          const aiming = [-length * 0.4, -length * 0.72].map((y, i) => (
            <g key={`aim-${i}`}>
              <rect x={-width * 0.28} y={y} width={width * 0.16} height={38} fill="#dbe4f0" />
              <rect x={width * 0.12} y={y} width={width * 0.16} height={38} fill="#dbe4f0" />
            </g>
          ));
          const selectedRwy = selectedRunwayId === runway.id;
          return (
            <g
              key={runway.id}
              transform={`translate(${runway.start.x} ${-runway.start.y}) rotate(${runway.headingDeg})`}
              onClick={(e) => {
                e.stopPropagation();
                selectRunway(runway.id);
              }}
              className="cursor-pointer"
            >
              <rect
                x={-width / 2 - 12}
                y={-length - 12}
                width={width + 24}
                height={length + 24}
                fill="#0d1522"
                stroke={selectedRwy ? '#38e0f0' : '#2b3c56'}
                strokeWidth={selectedRwy ? 5 : 3}
              />
              <rect x={-width / 2} y={-length} width={width} height={length} fill="#2a3548" />
              <rect x={-width / 2} y={-length} width={4} height={length} fill="#48566d" />
              <rect x={width / 2 - 4} y={-length} width={4} height={length} fill="#48566d" />
              <rect x={-0.9} y={-length + 70} width={1.8} height={length - 140} fill="#dbe4f0" opacity={0.18} />
              {stripes}
              {aiming}
              {thresholdBars}
              <rect x={-width * 0.34} y={-14} width={width * 0.68} height={6} fill="#dbe4f0" />
              {selectedRwy && (
                <rect
                  x={-width / 2}
                  y={-length}
                  width={width}
                  height={length}
                  fill="#38e0f0"
                  opacity={0.06}
                />
              )}
            </g>
          );
        })}

        {/* Buildings */}
        {airport.buildings.map((building) => {
          const fill =
            building.kind === 'terminal'
              ? '#16233a'
              : building.kind === 'hangar' || building.kind === 'maintenance'
                ? '#1a2438'
                : building.kind === 'tower'
                  ? '#1d2b45'
                  : '#141f31';
          const isSelected = selectedBuildingId === building.id;
          return (
            <g
              key={building.id}
              onClick={(e) => {
                e.stopPropagation();
                selectBuilding(building.id);
              }}
              className="cursor-pointer"
            >
              <polygon
                points={building.polygon.map((p) => `${p.x},${-p.y}`).join(' ')}
                fill={fill}
                stroke={isSelected ? '#38e0f0' : '#33455f'}
                strokeWidth={isSelected ? 4 : 2.5}
              />
              <polygon
                points={building.polygon.map((p) => `${p.x},${-p.y}`).join(' ')}
                fill="url(#buildingGradient)"
                opacity={0.5}
              />
            </g>
          );
        })}
      </>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [airport, nodeById, selectedRunwayId, selectedEdgeId, selectedBuildingId]);

  const labels = useMemo(() => {
    if (view.w > 22000) return null;
    return (
      <g>
        {airport.buildings
          .filter((b) => b.kind === 'terminal' || b.kind === 'hangar' || b.kind === 'tower')
          .map((b) => (
            <text
              key={`bl-${b.id}`}
              x={b.labelAt.x}
              y={-b.labelAt.y}
              textAnchor="middle"
              fill="#9fb0c8"
              fontSize={labelSize}
              fontWeight={600}
              letterSpacing={1}
              style={{ pointerEvents: 'none' }}
            >
              {b.name.toUpperCase()}
            </text>
          ))}
        {airport.runways.map((r) => (
          <g key={`rl-${r.id}`} style={{ pointerEvents: 'none' }}>
            <text
              x={r.start.x}
              y={-r.start.y - r.widthM}
              textAnchor="middle"
              fill="#e2ecf9"
              fontSize={runwayLabelSize}
              fontWeight={700}
              className="mono"
            >
              {r.designator}
            </text>
            <text
              x={r.start.x}
              y={-r.start.y - r.widthM + runwayLabelSize * 1.1}
              textAnchor="middle"
              fill="#7f95b1"
              fontSize={runwayLabelSize * 0.62}
              className="mono"
            >
              {r.lengthM}m
            </text>
            <text
              x={r.end.x}
              y={-r.end.y + r.widthM + runwayLabelSize}
              textAnchor="middle"
              fill="#e2ecf9"
              fontSize={runwayLabelSize}
              fontWeight={700}
              className="mono"
            >
              {r.reciprocal}
            </text>
          </g>
        ))}
      </g>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [airport, view.w, labelSize, runwayLabelSize]);

  const taxiwayLabels = useMemo(() => {
    if (view.w > 12000) return null;
    const seen = new Set<string>();
    return (
      <g style={{ pointerEvents: 'none' }}>
        {airport.taxiEdges.map((edge) => {
          if (seen.has(edge.name)) return null;
          const a = nodeById.get(edge.from);
          const b = nodeById.get(edge.to);
          if (!a || !b) return null;
          if (edge.name.includes('APN') || edge.name.includes('IN') || edge.name.includes('OUT')) return null;
          seen.add(edge.name);
          return (
            <text
              key={`tw-${edge.id}`}
              x={a.x}
              y={-a.y - 12}
              fill="#b9a05c"
              fontSize={labelSize * 0.9}
              fontWeight={700}
              className="mono"
              opacity={0.9}
            >
              {edge.name}
            </text>
          );
        })}
      </g>
    );
  }, [airport, nodeById, view.w, labelSize]);

  return (
    <div className={`relative h-full w-full overflow-hidden rounded-md bg-navy-950 map-grid ${className}`}>
      <svg
        ref={svgRef}
        viewBox={viewBox}
        className={`h-full w-full ${interactive ? 'cursor-grab active:cursor-grabbing' : ''}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={(e) => {
          if (!interactive) return;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setDrag({ x: e.clientX, y: e.clientY, moved: 0 });
        }}
        onPointerMove={(e) => {
          if (!drag || !interactive) return;
          const rect = svgRef.current?.getBoundingClientRect();
          if (!rect) return;
          const dx = ((e.clientX - drag.x) / rect.width) * view.w;
          const dy = ((e.clientY - drag.y) / rect.height) * view.h;
          setView((current) => ({ ...current, x: current.x - dx, y: current.y + dy }));
          setDrag({ x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) });
        }}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        <defs>
          <linearGradient id="buildingGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2b3d5a" />
            <stop offset="100%" stopColor="#131e30" />
          </linearGradient>
          <filter id="aircraftGlow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {staticLayers}

        {/* Apron stands */}
        {airport.stands.map((stand) => (
          <g
            key={stand.id}
            onClick={(e) => {
              e.stopPropagation();
              selectStand(stand.id);
            }}
            className="cursor-pointer"
          >
            <rect
              x={stand.x - 16}
              y={-stand.y - 16}
              width={32}
              height={32}
              transform={`rotate(${stand.headingDeg} ${stand.x} ${-stand.y})`}
              fill={selectedStandId === stand.id ? '#38e0f0' : '#182a44'}
              stroke={selectedStandId === stand.id ? '#38e0f0' : '#2f4568'}
              strokeWidth={2}
              opacity={0.95}
            />
            {view.w < 9000 && (
              <text
                x={stand.x}
                y={-stand.y + 3}
                textAnchor="middle"
                fontSize={labelSize * 0.72}
                fill="#7f95b1"
                className="mono"
                style={{ pointerEvents: 'none' }}
              >
                {stand.id.split('-')[1]}
              </text>
            )}
          </g>
        ))}

        {/* Holding points */}
        {airport.taxiNodes
          .filter((n) => n.kind === 'holding')
          .map((n) => (
            <g key={n.id} style={{ pointerEvents: 'none' }}>
              <circle cx={n.x} cy={-n.y} r={9} fill="none" stroke="#f5a524" strokeWidth={2.5} />
              <circle cx={n.x} cy={-n.y} r={2.5} fill="#f5a524" />
            </g>
          ))}

        {labels}
        {taxiwayLabels}

        {/* Closed segments */}
        {world.closedEdges.map((edgeId) => {
          const edge = airport.taxiEdges.find((e) => e.id === edgeId);
          if (!edge) return null;
          const a = nodeById.get(edge.from);
          const b = nodeById.get(edge.to);
          if (!a || !b) return null;
          return (
            <g key={`closed-${edgeId}`}>
              <line x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke="#f04a55" strokeWidth={edge.widthM} opacity={0.35} />
              <line x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke="#f04a55" strokeWidth={3} strokeDasharray="12 10" />
            </g>
          );
        })}

        {/* Selected route */}
        {selected?.route && (
          <g style={{ pointerEvents: 'none' }}>
            <polyline
              points={selected.route.points.map((p) => `${p.x},${-p.y}`).join(' ')}
              fill="none"
              stroke="#38e0f0"
              strokeWidth={Math.max(6, view.w * 0.0035)}
              opacity={0.85}
              strokeLinecap="round"
            />
            <polyline
              points={selected.route.points.map((p) => `${p.x},${-p.y}`).join(' ')}
              fill="none"
              stroke="#eafcff"
              strokeWidth={Math.max(1.6, view.w * 0.0009)}
              strokeDasharray="26 18"
            />
            {selected.route.nodeIds.map((id, i) => {
              if (i === 0 || i === selected.route!.nodeIds.length - 1) return null;
              const n = nodeById.get(id);
              if (!n) return null;
              return <circle key={id + i} cx={n.x} cy={-n.y} r={3} fill="#eafcff" opacity={0.6} />;
            })}
          </g>
        )}

        {/* Conflicts */}
        {world.conflicts.map((c) => (
          <g key={c.id} style={{ pointerEvents: 'none' }}>
            <circle
              cx={c.x}
              cy={-c.y}
              r={60}
              fill="none"
              stroke={c.severity === 'severe' ? '#f04a55' : '#f5a524'}
              strokeWidth={3}
              strokeDasharray="8 8"
            />
            <text x={c.x} y={-c.y - 70} textAnchor="middle" fill="#f04a55" fontSize={labelSize} fontWeight={700}>
              CONFLICT
            </text>
          </g>
        ))}

        {/* Emergency vehicles */}
        {world.vehicles.map((veh) => (
          <g key={veh.id} transform={`translate(${veh.x} ${-veh.y}) rotate(${veh.headingDeg})`}>
            <rect x={-6} y={-11} width={12} height={22} rx={2} fill="#f04a55" stroke="#fff" strokeWidth={1.5} />
            <rect x={-3} y={-4} width={6} height={4} fill="#fff" opacity={0.8} />
          </g>
        ))}

        {/* Replay ghosts */}
        {replayFrames?.map((frame) => (
          <path
            key={`rf-${frame.id}`}
            d={planePath(scale)}
            transform={`translate(${frame.x} ${-frame.y}) rotate(${frame.headingDeg})`}
            fill="#8b7cff"
            opacity={0.75}
          />
        ))}

        {/* Aircraft */}
        {aircraft.map((a) => {
          const colour = PHASE_COLOUR[a.phase] ?? '#38e0f0';
          const selectedThis = a.id === selectedAircraftId;
          return (
            <g
              key={a.id}
              transform={`translate(${a.x} ${-a.y}) rotate(${a.headingDeg})`}
              onClick={(e) => {
                e.stopPropagation();
                selectAircraft(a.id);
              }}
              className="cursor-pointer"
              style={{ transition: 'transform 100ms linear' }}
            >
              <path
                d={planePath(scale)}
                fill={colour}
                stroke={selectedThis ? '#ffffff' : '#05080f'}
                strokeWidth={selectedThis ? 2.4 : 1.2}
                filter={selectedThis ? 'url(#aircraftGlow)' : undefined}
              />
              <g transform={`rotate(${-a.headingDeg})`}>
                <text
                  x={0}
                  y={-scale * 1.6}
                  textAnchor="middle"
                  fill={selectedThis ? '#ffffff' : '#c7d5e6'}
                  fontSize={labelSize}
                  fontWeight={700}
                  className="mono"
                  style={{ pointerEvents: 'none' }}
                >
                  {a.callsign}
                </text>
                {selectedThis && (
                  <text
                    x={0}
                    y={scale * 2.4}
                    textAnchor="middle"
                    fill={colour}
                    fontSize={labelSize * 0.8}
                    className="mono"
                    style={{ pointerEvents: 'none' }}
                  >
                    {a.phase.toUpperCase()} · {Math.round(a.groundSpeedMs * 1.94384)}kt
                  </text>
                )}
              </g>
            </g>
          );
        })}
      </svg>

      {/* Controls */}
      <div className="absolute right-3 top-3 flex flex-col gap-1">
        <button
          className="btn btn-sm h-7 w-7 justify-center p-0"
          onClick={() =>
            setView((cur) => {
              const w = Math.max(500, cur.w / 1.4);
              return { x: cur.x + (cur.w - w) / 2, y: cur.y + (cur.h - cur.h * (w / cur.w)) / 2, w, h: cur.h * (w / cur.w) };
            })
          }
          title="Zoom in"
        >
          +
        </button>
        <button
          className="btn btn-sm h-7 w-7 justify-center p-0"
          onClick={() =>
            setView((cur) => {
              const w = Math.min(60000, cur.w * 1.4);
              return { x: cur.x + (cur.w - w) / 2, y: cur.y + (cur.h - cur.h * (w / cur.w)) / 2, w, h: cur.h * (w / cur.w) };
            })
          }
          title="Zoom out"
        >
          −
        </button>
        <button
          className="btn btn-sm h-7 w-7 justify-center p-0 text-[9px]"
          onClick={() => setView(initialView(airport))}
          title="Fit airport"
        >
          FIT
        </button>
      </div>

      {showLegend && (
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-panel-edge/80 bg-navy-950/85 px-2.5 py-1.5 text-[9.5px] font-medium uppercase tracking-wider text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-avia-cyan" /> Taxi
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-avia-amber" /> Hold
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-avia-green" /> Airborne
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-avia-red" /> Emergency
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-avia-violet" /> Replay
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-slate-500" /> Parked
          </span>
        </div>
      )}

      <div className="pointer-events-none absolute right-3 bottom-3 rounded border border-panel-edge/80 bg-navy-950/85 px-2 py-1 text-[9.5px] uppercase tracking-wider text-slate-500">
        {airport.icao} · {(view.w / 1000).toFixed(1)} km across
      </div>
    </div>
  );
}
