import type { AircraftType, SimAircraft, WeatherState } from '../types';
import { avionicsAvailable } from '../simulation/systems';
import { clamp } from '../algorithms/geometry';

const CYAN = '#38e0f0';
const GREEN = '#2fd48a';
const AMBER = '#f5a524';
const RED = '#f04a55';
const WHITE = '#e8f1fb';

function Tape({
  side,
  value,
  unit,
  ticks,
  pixelsPerUnit,
  format,
  tone = WHITE,
}: {
  side: 'left' | 'right';
  value: number;
  unit: string;
  ticks: number[];
  pixelsPerUnit: number;
  format: (v: number) => string;
  tone?: string;
}) {
  const x = side === 'left' ? 0 : 300;
  const cy = 160;
  return (
    <g>
      <rect x={x} y={40} width={40} height={240} fill="#05080f" opacity={0.85} />
      <line x1={side === 'left' ? 40 : 300} y1={40} x2={side === 'left' ? 40 : 300} y2={280} stroke="#243650" />
      {ticks.map((tick) => {
        const delta = (tick - value) * pixelsPerUnit;
        if (Math.abs(delta) > 108) return null;
        const y = cy - delta;
        return (
          <g key={tick}>
            <line
              x1={side === 'left' ? 28 : 312}
              y1={y}
              x2={side === 'left' ? 40 : 300}
              y2={y}
              stroke="#5c7590"
              strokeWidth={1}
            />
            <text
              x={side === 'left' ? 24 : 316}
              y={y + 3.5}
              textAnchor={side === 'left' ? 'end' : 'start'}
              fill="#7f95b1"
              fontSize={9}
              className="mono"
            >
              {format(tick)}
            </text>
          </g>
        );
      })}
      <rect x={side === 'left' ? 2 : 300} y={cy - 11} width={38} height={22} fill="#05080f" stroke={tone} strokeWidth={1.4} />
      <text
        x={side === 'left' ? 21 : 319}
        y={cy + 5}
        textAnchor="middle"
        fill={tone}
        fontSize={13}
        fontWeight={700}
        className="mono"
      >
        {format(value)}
      </text>
      <text x={side === 'left' ? 21 : 319} y={35} textAnchor="middle" fill="#64748b" fontSize={8} className="mono">
        {unit}
      </text>
    </g>
  );
}

export function PFD({
  aircraft,
  type,
  weather,
}: {
  aircraft: SimAircraft;
  type: AircraftType;
  weather: WeatherState;
}) {
  const available = avionicsAvailable(aircraft.systems);
  const cx = 170;
  const cy = 160;
  const pitchOffset = clamp(aircraft.pitchDeg, -30, 30) * 3.2;
  const roll = clamp(aircraft.rollDeg, -45, 45);
  const speed = Math.round(aircraft.iasKt);
  const alt = Math.round(aircraft.altitudeFt);
  const heading = Math.round(aircraft.headingDeg);
  const speedTicks = Array.from({ length: 25 }, (_, i) => Math.round((speed - 60 + i * 10) / 10) * 10);
  const altTicks = Array.from({ length: 25 }, (_, i) => Math.round((alt - 1200 + i * 200) / 200) * 200);

  return (
    <svg viewBox="0 0 340 320" className="h-full w-full">
      <defs>
        <clipPath id="pfdClip">
          <rect x={42} y={40} width={258} height={240} rx={3} />
        </clipPath>
      </defs>
      <rect width={340} height={320} fill="#04070d" rx={4} />
      <rect x={42} y={40} width={258} height={240} fill="#0a1220" />

      {!available ? (
        <g>
          <rect x={42} y={40} width={258} height={240} fill="#120a0c" />
          <text x={cx} y={150} textAnchor="middle" fill={RED} fontSize={22} fontWeight={700} className="mono">
            ATT
          </text>
          <text x={cx} y={178} textAnchor="middle" fill={RED} fontSize={11} className="mono">
            INSTRUMENT SOURCE FAILED
          </text>
          <text x={cx} y={200} textAnchor="middle" fill="#7f95b1" fontSize={9} className="mono">
            Battery / generators offline
          </text>
        </g>
      ) : (
        <>
          <g clipPath="url(#pfdClip)">
            <g transform={`translate(${cx} ${cy}) rotate(${-roll})`}>
              <g transform={`translate(0 ${pitchOffset})`}>
                <rect x={-400} y={-500} width={800} height={500} fill="#1a5c96" />
                <rect x={-400} y={0} width={800} height={500} fill="#6b4a26" />
                <line x1={-400} y1={0} x2={400} y2={0} stroke="#dbe4f0" strokeWidth={2} />
                {[-25, -20, -15, -10, -5, 5, 10, 15, 20, 25].map((angle) => {
                  const y = -angle * 3.2;
                  const half = angle % 10 === 0 ? 52 : 30;
                  return (
                    <g key={angle}>
                      <line x1={-half} y1={y} x2={half} y2={y} stroke="#dbe4f0" strokeWidth={angle % 10 === 0 ? 1.6 : 1} />
                      {angle % 10 === 0 && (
                        <>
                          <text x={-half - 6} y={y + 4} textAnchor="end" fill="#dbe4f0" fontSize={9} className="mono">
                            {Math.abs(angle)}
                          </text>
                          <text x={half + 6} y={y + 4} textAnchor="start" fill="#dbe4f0" fontSize={9} className="mono">
                            {Math.abs(angle)}
                          </text>
                        </>
                      )}
                    </g>
                  );
                })}
              </g>
            </g>

            {/* Bank scale */}
            <g transform={`translate(${cx} 62)`}>
              {[-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60].map((a) => (
                <line
                  key={a}
                  x1={0}
                  y1={-70}
                  x2={0}
                  y2={-62}
                  stroke="#7f95b1"
                  strokeWidth={a % 30 === 0 ? 1.8 : 1}
                  transform={`rotate(${a})`}
                />
              ))}
              <polygon points="-5,-60 5,-60 0,-52" fill={roll > 30 || roll < -30 ? AMBER : WHITE} />
            </g>

            {/* Flight director */}
            <g stroke={GREEN} strokeWidth={2} opacity={0.9}>
              <line x1={cx - 34} y1={cy - pitchOffset * 0.55 + 10} x2={cx + 34} y2={cy - pitchOffset * 0.55 + 10} />
              <line x1={cx + 60} y1={cy - 46} x2={cx + 60} y2={cy + 46} transform={`rotate(${clamp(aircraft.rollDeg * 0.5, -20, 20)} ${cx} ${cy})`} />
            </g>

            {/* Aircraft reference symbol */}
            <g fill="none" stroke={AMBER} strokeWidth={3}>
              <line x1={cx - 70} y1={cy} x2={cx - 18} y2={cy} />
              <line x1={cx + 18} y1={cy} x2={cx + 70} y2={cy} />
              <circle cx={cx} cy={cy} r={2.4} fill={AMBER} />
            </g>
          </g>

          <Tape
            side="left"
            value={speed}
            unit="IAS KT"
            ticks={speedTicks}
            pixelsPerUnit={1.9}
            format={(v) => `${Math.round(v)}`}
            tone={WHITE}
          />
          <Tape
            side="right"
            value={alt}
            unit="ALT FT"
            ticks={altTicks}
            pixelsPerUnit={0.105}
            format={(v) => `${Math.round(v / 10) * 10}`}
            tone={CYAN}
          />

          {/* Vertical speed */}
          <g transform="translate(322 160)">
            <line x1={0} y1={-60} x2={0} y2={60} stroke="#243650" />
            {[-2000, -1000, 0, 1000, 2000].map((v) => (
              <line key={v} x1={-3} y1={-v / 40} x2={4} y2={-v / 40} stroke="#5c7590" />
            ))}
            <rect
              x={4}
              y={clamp(-aircraft.verticalSpeedFpm / 45, -56, 56)}
              width={10}
              height={4}
              fill={Math.abs(aircraft.verticalSpeedFpm) > 1500 ? AMBER : GREEN}
            />
          </g>

          {/* FMA */}
          <g>
            <rect x={42} y={22} width={258} height={15} fill="#08121f" />
            <text x={62} y={33} fill={aircraft.systems.autothrustOn ? GREEN : '#4b5c72'} fontSize={9} className="mono">
              {aircraft.systems.autothrustOn ? 'SPEED' : 'MAN'}
            </text>
            <text x={126} y={33} fill={aircraft.systems.autopilotOn ? GREEN : '#4b5c72'} fontSize={9} className="mono">
              {aircraft.systems.autopilotOn ? 'HDG' : 'OFF'}
            </text>
            <text x={186} y={33} fill={aircraft.systems.autopilotOn ? GREEN : '#4b5c72'} fontSize={9} className="mono">
              {aircraft.systems.autopilotOn ? 'ALT' : 'OFF'}
            </text>
            <text x={240} y={33} fill={aircraft.phase === 'approach' ? GREEN : '#4b5c72'} fontSize={9} className="mono">
              {aircraft.phase === 'approach' ? 'G/S' : ''}
            </text>
            <text x={44} y={15} fill="#5c7590" fontSize={7.5} className="mono">
              {aircraft.phase.toUpperCase()}
            </text>
          </g>

          {/* Radio altitude */}
          {aircraft.motion === 'air' && aircraft.altitudeFt < 2500 && (
            <text x={cx} y={270} textAnchor="middle" fill={GREEN} fontSize={10} className="mono">
              RA {Math.round(aircraft.altitudeFt)} FT
            </text>
          )}

          {/* Heading */}
          <rect x={cx - 34} y={285} width={68} height={20} fill="#08121f" stroke="#243650" />
          <text x={cx} y={299} textAnchor="middle" fill={WHITE} fontSize={11} fontWeight={600} className="mono">
            {heading.toString().padStart(3, '0')}°
          </text>
          <text x={cx - 62} y={299} textAnchor="middle" fill="#64748b" fontSize={8} className="mono">
            HDG
          </text>
          <text x={cx + 62} y={299} textAnchor="middle" fill="#64748b" fontSize={8} className="mono">
            GS {Math.round(aircraft.groundSpeedMs * 1.94384)} KT
          </text>
          <text x={48} y={308} fill="#4b5c72" fontSize={8} className="mono">
            {type.icaoType} · WIND {weather.windDirectionDeg.toString().padStart(3, '0')}/
            {weather.windSpeedKt}
          </text>
        </>
      )}
    </svg>
  );
}

export function ND({
  aircraft,
  type,
}: {
  aircraft: SimAircraft;
  type: AircraftType;
}) {
  const available = avionicsAvailable(aircraft.systems);
  const cx = 170;
  const cy = 158;
  const radius = 118;
  const rangeM = 4 * 1852;
  const scale = radius / rangeM;
  const hRad = (aircraft.headingDeg * Math.PI) / 180;
  const cos = Math.cos(hRad);
  const sin = Math.sin(hRad);
  const project = (dx: number, dy: number) => {
    const sx = dx * cos - dy * sin;
    const sy = -(dx * sin + dy * cos);
    return { x: cx + sx * scale, y: cy + sy * scale };
  };

  const nodes = aircraft.route?.nodeIds ?? [];
  const airport = useAirportNodes();
  const routePoints = nodes
    .map((id) => airport.get(id))
    .filter(Boolean)
    .map((n) => project(n!.x - aircraft.x, n!.y - aircraft.y));

  return (
    <svg viewBox="0 0 340 320" className="h-full w-full">
      <rect width={340} height={320} fill="#04070d" rx={4} />
      <circle cx={cx} cy={cy} r={radius + 6} fill="#071120" stroke="#243650" />
      {!available ? (
        <text x={cx} y={cy} textAnchor="middle" fill={RED} fontSize={12} className="mono">
          ND UNAVAILABLE
        </text>
      ) : (
        <>
          <g transform={`rotate(${-aircraft.headingDeg} ${cx} ${cy})`}>
            <circle cx={cx} cy={cy} r={radius} fill="none" stroke="#2a3f5c" />
            {Array.from({ length: 36 }, (_, i) => i * 10).map((deg) => {
              const rOuter = radius;
              const rInner = deg % 30 === 0 ? radius - 12 : radius - 6;
              const rad = (deg * Math.PI) / 180;
              const x1 = cx + Math.sin(rad) * rInner;
              const y1 = cy - Math.cos(rad) * rInner;
              const x2 = cx + Math.sin(rad) * rOuter;
              const y2 = cy - Math.cos(rad) * rOuter;
              return (
                <g key={deg}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#48627f" strokeWidth={deg % 30 === 0 ? 1.6 : 1} />
                  {deg % 30 === 0 && (
                    <text
                      x={cx + Math.sin(rad) * (radius - 24)}
                      y={cy - Math.cos(rad) * (radius - 24) + 3}
                      textAnchor="middle"
                      fill="#8ba3bd"
                      fontSize={9}
                      className="mono"
                      transform={`rotate(${deg} ${cx + Math.sin(rad) * (radius - 24)} ${cy - Math.cos(rad) * (radius - 24)})`}
                    >
                      {(deg / 10).toString().padStart(2, '0')}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Track line */}
          {aircraft.route && routePoints.length > 1 && (
            <polyline
              points={routePoints.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={CYAN}
              strokeWidth={2}
              opacity={0.85}
            />
          )}
          {routePoints.map((p, i) =>
            i % Math.max(1, Math.floor(routePoints.length / 8)) === 0 ? (
              <circle key={i} cx={p.x} cy={p.y} r={2} fill={CYAN} />
            ) : null,
          )}

          {/* Runway symbol ahead */}
          {aircraft.runwayId && aircraft.assignedRunwayEnd && <RunwaySymbol aircraft={aircraft} project={project} />}

          {/* Own ship */}
          <g>
            <polygon points={`${cx},${cy - 10} ${cx + 6},${cy + 6} ${cx},${cy + 2} ${cx - 6},${cy + 6}`} fill={WHITE} />
            <line x1={cx - 34} y1={cy} x2={cx - 10} y2={cy} stroke={WHITE} strokeWidth={2} />
            <line x1={cx + 10} y1={cy} x2={cx + 34} y2={cy} stroke={WHITE} strokeWidth={2} />
          </g>

          <text x={12} y={22} fill={GREEN} fontSize={9} className="mono">
            GS {Math.round(aircraft.groundSpeedMs * 1.94384)}
          </text>
          <text x={12} y={34} fill="#8ba3bd" fontSize={9} className="mono">
            TAS {Math.round(aircraft.iasKt)}
          </text>
          <text x={328} y={22} textAnchor="end" fill="#8ba3bd" fontSize={9} className="mono">
            RNG 4 NM
          </text>
          <text x={328} y={34} textAnchor="end" fill="#8ba3bd" fontSize={9} className="mono">
            {type.icaoType}
          </text>
          <text x={12} y={306} fill="#8ba3bd" fontSize={9} className="mono">
            HDG {Math.round(aircraft.headingDeg).toString().padStart(3, '0')}
          </text>
          <text x={328} y={306} textAnchor="end" fill="#8ba3bd" fontSize={9} className="mono">
            {aircraft.targetLabel ?? 'NO ROUTE'}
          </text>
        </>
      )}
    </svg>
  );
}

function useAirportNodes(): Map<string, { x: number; y: number }> {
  const world = useStoreWorld();
  const airport = getAirportCached(world.airportId);
  return new Map(airport.taxiNodes.map((n) => [n.id, { x: n.x, y: n.y }]));
}

// Local imports kept at the bottom to avoid a circular-looking import block.
import { useSimStore } from '../store/useSimStore';
import { getAirport } from '../data/airports';

function useStoreWorld() {
  return useSimStore((s) => s.world);
}

function getAirportCached(id: string) {
  return getAirport(id);
}

function RunwaySymbol({
  aircraft,
  project,
}: {
  aircraft: SimAircraft;
  project: (dx: number, dy: number) => { x: number; y: number };
}) {
  const world = useSimStore((s) => s.world);
  const airport = getAirport(world.airportId);
  const runway = airport.runways.find((r) => r.id === aircraft.runwayId);
  if (!runway) return null;
  const point = project(runway.start.x - aircraft.x, runway.start.y - aircraft.y);
  return (
    <g transform={`translate(${point.x} ${point.y})`}>
      <rect x={-8} y={-2} width={16} height={4} fill={AMBER} />
      <text x={0} y={12} textAnchor="middle" fill={AMBER} fontSize={7.5} className="mono">
        {runway.designator}
      </text>
    </g>
  );
}

export function EngineGauges({ aircraft, type }: { aircraft: SimAircraft; type: AircraftType }) {
  return (
    <div className="flex gap-2">
      {type.engines.count === 2 &&
        [0, 1].map((i) => {
          const n1 = Math.round(aircraft.systems.engineN1[i] ?? 0);
          const egt = Math.round(aircraft.systems.engineEgtC[i] ?? 0);
          const failed = aircraft.systems.failures.includes(`engine-failure-${i + 1}`);
          const running = aircraft.systems.engineRunning[i] && !failed;
          return (
            <div key={i} className="flex-1 rounded border border-panel-edge bg-navy-950 p-1.5">
              <div className="mb-1 flex items-center justify-between text-[8.5px] uppercase tracking-wider text-slate-500">
                <span>ENG {i + 1}</span>
                <span className={failed ? 'text-avia-red' : running ? 'text-avia-green' : 'text-slate-600'}>
                  {failed ? 'FAIL' : running ? 'RUN' : 'OFF'}
                </span>
              </div>
              <svg viewBox="0 0 60 100" className="h-[92px] w-full">
                <rect x={18} y={4} width={24} height={80} fill="#08121f" stroke="#243650" />
                {[0, 25, 50, 75, 100].map((t) => (
                  <line key={t} x1={12} y1={84 - (t / 110) * 80} x2={18} y2={84 - (t / 110) * 80} stroke="#3d5470" />
                ))}
                <rect
                  x={20}
                  y={84 - (Math.min(110, n1) / 110) * 80}
                  width={20}
                  height={(Math.min(110, n1) / 110) * 80}
                  fill={failed ? RED : n1 > 95 ? AMBER : CYAN}
                  opacity={0.85}
                />
                <rect x={40} y={84 - (Math.min(110, n1) / 110) * 80} width={2} height={4} fill={WHITE} />
                <line x1={18} y1={84 - (100 / 110) * 80} x2={42} y2={84 - (100 / 110) * 80} stroke={RED} strokeWidth={1} strokeDasharray="2 2" />
                <text x={30} y={96} textAnchor="middle" fill={WHITE} fontSize={10} className="mono" fontWeight={700}>
                  {n1}
                </text>
              </svg>
              <div className="flex justify-between text-[8px] text-slate-500">
                <span>N1 %</span>
                <span className={egt > 800 ? 'text-avia-amber' : ''}>{egt}°C</span>
              </div>
            </div>
          );
        })}
    </div>
  );
}
