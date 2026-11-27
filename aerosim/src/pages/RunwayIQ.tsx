import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSimStore } from '../store/useSimStore';
import { AIRCRAFT_TYPES, getAircraftType } from '../data/aircraft';
import { getAirport, runwayEnds } from '../data/airports';
import {
  analyseRunway,
  performanceSweep,
  windComponents,
  type PerformanceInput,
  type PerformanceResult,
} from '../algorithms/runway';
import { densityAltitudeFt, pressureAltitudeFt } from '../algorithms/atmosphere';
import { Badge, DataRow, NumberField, Panel, ProgressBar, SelectField, SliderField, Stat } from '../components/ui';

const chartAxis = { stroke: '#4b5c72', fontSize: 9, fontFamily: 'JetBrains Mono' };
const tooltipStyle = {
  background: '#0a1120',
  border: '1px solid #1c2b44',
  borderRadius: 4,
  fontSize: 11,
  color: '#e2e8f0',
};

export default function RunwayIQ() {
  const world = useSimStore((s) => s.world);
  const qi = useSimStore((s) => s.runwayiq);
  const setRunwayIQ = useSimStore((s) => s.setRunwayIQ);
  const setWeather = useSimStore((s) => s.setWeather);
  const applyWeatherPreset = useSimStore((s) => s.applyWeatherPreset);
  const comparisons = useSimStore((s) => s.comparisons);
  const setComparison = useSimStore((s) => s.setComparison);
  const addComparison = useSimStore((s) => s.addComparison);
  const removeComparison = useSimStore((s) => s.removeComparison);

  const airport = getAirport(world.airportId);
  const type = getAircraftType(qi.typeId);
  const runway = airport.runways.find((r) => r.id === qi.runwayId) ?? airport.runways[0];
  const ends = runwayEnds(airport);
  const end = ends.find((e) => e.runwayId === runway.id && e.designator === qi.designator) ?? ends.find((e) => e.runwayId === runway.id) ?? ends[0];

  const weather = { ...world.weather, runwayCondition: qi.surface };

  const input: PerformanceInput = useMemo(
    () => ({
      aircraft: type,
      runway,
      weather,
      weightKg: qi.weightKg,
      mode: qi.mode,
      runwayHeadingDeg: end?.headingDeg ?? runway.headingDeg,
      slopePercent: qi.slopePercent,
      surfaceCondition: qi.surface,
      thrustSetting: qi.thrust,
      flapSetting: qi.flap,
      braking: qi.braking,
    }),
    [type, runway, weather, qi, end],
  );

  const result: PerformanceResult = useMemo(() => analyseRunway(input), [input]);

  const tempSweep = useMemo(() => performanceSweep(input, 'temperature', -10, 45, 11), [input]);
  const weightSweep = useMemo(
    () => performanceSweep(input, 'weight', Math.round(type.mtowKg * 0.65), type.mtowKg, 10),
    [input, type],
  );
  const windSweep = useMemo(() => performanceSweep(input, 'wind', -15, 30, 9), [input]);
  const daSweep = useMemo(() => {
    const points = performanceSweep(input, 'temperature', -10, 45, 12);
    const pa = pressureAltitudeFt(runway.elevationFt, weather.qnhHpa);
    return points.map((p) => ({
      x: Math.round(densityAltitudeFt(pa, p.x)),
      factored: p.factored,
    }));
  }, [input, runway, weather.qnhHpa]);
  const lengthSweep = useMemo(
    () => performanceSweep(input, 'runwayLength', 1500, Math.max(4600, runway.lengthM + 800), 10),
    [input, runway],
  );

  const availableM = runway.lengthM;
  const requiredM = result.factoredDistanceM;
  const utilisation = (requiredM / availableM) * 100;
  const crosswind = windComponents(weather.windDirectionDeg, weather.windSpeedKt, end?.headingDeg ?? runway.headingDeg);

  const comparisonResults = comparisons.map((c) => {
    const compWeather = {
      ...weather,
      temperatureC: c.temperatureC,
      windSpeedKt: Math.abs(c.headwindKt),
      windDirectionDeg: c.headwindKt >= 0 ? end.headingDeg : (end.headingDeg + 180) % 360,
      runwayCondition: c.surface,
    };
    const comp = analyseRunway({ ...input, weather: compWeather, weightKg: c.weightKg, surfaceCondition: c.surface });
    return { scenario: c, result: comp };
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="kicker">RunwayIQ · runway analysis & performance</div>
          <h1 className="mt-1 text-lg font-semibold tracking-tight text-white">
            {airport.icao} · {runway.designator}/{runway.reciprocal}
          </h1>
          <p className="text-[11px] text-slate-500">
            {type.manufacturer} {type.model} · {runway.lengthM} m × {runway.widthM} m · {runway.surface} ·
            elevation {runway.elevationFt} ft
          </p>
        </div>
        <div className="flex items-center gap-1 rounded border border-panel-edge p-0.5">
          {(['takeoff', 'landing'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setRunwayIQ({ mode })}
              className={`rounded px-3 py-1 text-[11px] font-semibold capitalize ${
                qi.mode === mode ? 'bg-avia-blue/20 text-avia-cyan' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {mode} analysis
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[300px_minmax(0,1fr)_300px]">
        <div className="space-y-3">
          <Panel title="Selection">
            <div className="space-y-2">
              <SelectField
                label="Runway end"
                value={end.designator}
                options={ends.map((e) => ({ value: e.designator, label: `${e.designator} · ${e.runwayId.replace('RWY-', '')} · ${e.lengthM} m` }))}
                onChange={(value) => {
                  const next = ends.find((e) => e.designator === value);
                  setRunwayIQ({ designator: value, runwayId: next?.runwayId ?? qi.runwayId });
                }}
              />
              <SelectField
                label="Aircraft"
                value={qi.typeId}
                options={AIRCRAFT_TYPES.map((t) => ({ value: t.id, label: `${t.manufacturer} ${t.model}` }))}
                onChange={(value) => setRunwayIQ({ typeId: value })}
              />
              <NumberField
                label={qi.mode === 'takeoff' ? 'Takeoff weight' : 'Landing weight'}
                value={qi.weightKg}
                min={type.oewKg}
                max={type.mtowKg}
                step={500}
                unit="kg"
                onChange={(v) => setRunwayIQ({ weightKg: v })}
                hint={`MTOW ${type.mtowKg.toLocaleString()} kg · MLW ${type.mlwKg.toLocaleString()} kg`}
              />
              <div>
                <div className="mb-1 flex justify-between text-[10px] text-slate-500">
                  <span className="label mb-0">Weight</span>
                  <span className="mono">
                    {((qi.weightKg / type.mtowKg) * 100).toFixed(0)}% MTOW
                  </span>
                </div>
                <input
                  type="range"
                  className="w-full"
                  min={type.oewKg}
                  max={type.mtowKg}
                  step={500}
                  value={qi.weightKg}
                  onChange={(e) => setRunwayIQ({ weightKg: Number(e.target.value) })}
                />
              </div>
              <NumberField
                label="Runway slope"
                value={qi.slopePercent}
                min={-2}
                max={2}
                step={0.1}
                unit="%"
                onChange={(v) => setRunwayIQ({ slopePercent: v })}
                hint="Positive = uphill in the direction of travel"
              />
            </div>
          </Panel>

          <Panel
            title="Environment"
            subtitle="Shared weather engine"
            actions={
              <select className="select max-w-[120px] py-0.5 text-[10px]" onChange={(e) => applyWeatherPreset(e.target.value)} value={world.weather.preset}>
                <option value="custom">Custom</option>
                <option value="standard">Standard</option>
                <option value="hot">Hot</option>
                <option value="cold">Cold</option>
                <option value="headwind">Headwind</option>
                <option value="tailwind">Tailwind</option>
                <option value="crosswind">Crosswind</option>
                <option value="wet">Wet</option>
                <option value="contaminated">Contaminated</option>
              </select>
            }
          >
            <div className="space-y-2">
              <NumberField
                label="Temperature"
                value={world.weather.temperatureC}
                min={-40}
                max={55}
                step={1}
                unit="°C"
                onChange={(v) => setWeather({ temperatureC: v })}
              />
              <NumberField
                label="QNH"
                value={world.weather.qnhHpa}
                min={950}
                max={1050}
                step={1}
                unit="hPa"
                onChange={(v) => setWeather({ qnhHpa: v })}
              />
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="Wind dir"
                  value={world.weather.windDirectionDeg}
                  min={0}
                  max={359}
                  step={10}
                  unit="°"
                  onChange={(v) => setWeather({ windDirectionDeg: v })}
                />
                <NumberField
                  label="Wind speed"
                  value={world.weather.windSpeedKt}
                  min={0}
                  max={60}
                  step={1}
                  unit="kt"
                  onChange={(v) => setWeather({ windSpeedKt: v })}
                />
              </div>
              <SelectField
                label="Runway condition"
                value={qi.surface}
                options={[
                  { value: 'dry', label: 'Dry' },
                  { value: 'wet', label: 'Wet' },
                  { value: 'contaminated', label: 'Contaminated' },
                ]}
                onChange={(value) => setRunwayIQ({ surface: value })}
              />
              <SliderField
                label="Thrust setting"
                value={qi.thrust}
                min={0.7}
                max={1}
                step={0.01}
                format={(v) => `${(v * 100).toFixed(0)}%`}
                onChange={(v) => setRunwayIQ({ thrust: v })}
              />
              <SliderField
                label="Flap setting"
                value={qi.flap}
                min={1}
                max={4}
                step={1}
                format={(v) => `Flaps ${v}`}
                onChange={(v) => setRunwayIQ({ flap: v })}
              />
              {qi.mode === 'landing' && (
                <SelectField
                  label="Braking"
                  value={qi.braking}
                  options={[
                    { value: 'low', label: 'Low' },
                    { value: 'medium', label: 'Medium' },
                    { value: 'high', label: 'High' },
                  ]}
                  onChange={(value) => setRunwayIQ({ braking: value })}
                />
              )}
            </div>
          </Panel>
        </div>

        <div className="space-y-3">
          <Panel title="Performance summary" subtitle={`${qi.mode === 'takeoff' ? 'Takeoff' : 'Landing'} · ${type.model}`}>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Stat
                label={qi.mode === 'takeoff' ? 'Est. takeoff distance' : 'Est. landing distance'}
                value={Math.round(result.factoredDistanceM).toLocaleString()}
                unit="m"
                tone={result.marginM < 0 ? 'red' : result.marginM < result.availableM * 0.15 ? 'amber' : 'cyan'}
                hint="Factored distance"
              />
              <Stat label="Available runway" value={result.availableM.toLocaleString()} unit="m" />
              <Stat
                label="Remaining margin"
                value={Math.round(result.marginM).toLocaleString()}
                unit="m"
                tone={result.marginM < 0 ? 'red' : result.marginM < 300 ? 'amber' : 'green'}
              />
              <Stat
                label="Runway utilisation"
                value={Math.round(utilisation)}
                unit="%"
                tone={utilisation > 100 ? 'red' : utilisation > 85 ? 'amber' : 'green'}
              />
            </div>
            <div className="mt-3">
              <ProgressBar
                value={Math.min(100, utilisation)}
                tone={utilisation > 100 ? 'red' : utilisation > 85 ? 'amber' : 'cyan'}
                height={8}
              />
              <div className="mt-1 flex justify-between text-[9.5px] uppercase tracking-wider text-slate-500">
                <span>TOD {Math.round(requiredM)} m</span>
                <span>{Math.round(availableM)} m available</span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-5">
              <Stat label="Pressure alt" value={Math.round(result.pressureAltitudeFt).toLocaleString()} unit="ft" size="sm" />
              <Stat label="Density alt" value={Math.round(result.densityAltitudeFt).toLocaleString()} unit="ft" size="sm" tone="amber" />
              <Stat label="ISA deviation" value={`${result.isaDeviationC >= 0 ? '+' : ''}${result.isaDeviationC.toFixed(1)}`} unit="°C" size="sm" />
              <Stat
                label={result.headwindKt >= 0 ? 'Headwind' : 'Tailwind'}
                value={Math.abs(Math.round(result.headwindKt))}
                unit="kt"
                tone={result.headwindKt >= 0 ? 'green' : 'red'}
                size="sm"
              />
              <Stat
                label="Crosswind"
                value={Math.abs(Math.round(crosswind.crosswindKt))}
                unit="kt"
                tone={Math.abs(crosswind.crosswindKt) > result.crosswindGuidanceKt ? 'red' : 'cyan'}
                size="sm"
              />
            </div>
          </Panel>

          <Panel title="Runway diagram" subtitle={`${runway.designator}/${runway.reciprocal} · ${qi.mode} direction ${end.designator}`}>
            <RunwayDiagram
              designator={end.designator}
              reciprocal={runway.designator === end.designator ? runway.reciprocal : runway.designator}
              lengthM={runway.lengthM}
              widthM={runway.widthM}
              requiredM={requiredM}
              headwindKt={result.headwindKt}
              crosswindKt={result.crosswindKt}
              windDir={weather.windDirectionDeg}
              windSpeed={weather.windSpeedKt}
              mode={qi.mode}
            />
          </Panel>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Panel title="Temperature vs distance" subtitle="Estimated distance (m) by OAT">
              <div className="h-[170px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={tempSweep} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="#172335" strokeDasharray="3 3" />
                    <XAxis dataKey="x" tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} unit="°" />
                    <YAxis tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} />
                    <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `${v}°C`} />
                    <Line type="monotone" dataKey="factored" stroke="#38e0f0" strokeWidth={2} dot={false} name="Factored" />
                    <ReferenceLine y={availableM} stroke="#f04a55" strokeDasharray="4 4" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Weight vs distance" subtitle="Estimated distance (m) by mass">
              <div className="h-[170px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={weightSweep} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="#172335" strokeDasharray="3 3" />
                    <XAxis dataKey="x" tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} tickFormatter={(v) => `${Math.round(v / 1000)}t`} />
                    <YAxis tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} />
                    <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `${Number(v).toLocaleString()} kg`} />
                    <Line type="monotone" dataKey="factored" stroke="#3f8cff" strokeWidth={2} dot={false} name="Factored" />
                    <ReferenceLine y={availableM} stroke="#f04a55" strokeDasharray="4 4" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Wind vs runway performance" subtitle="Negative = tailwind">
              <div className="h-[170px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={windSweep} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="#172335" strokeDasharray="3 3" />
                    <XAxis dataKey="x" tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} unit="kt" />
                    <YAxis tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} />
                    <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `${v} kt component`} />
                    <Line type="monotone" dataKey="factored" stroke="#f5a524" strokeWidth={2} dot={false} name="Factored" />
                    <ReferenceLine x={0} stroke="#4b5c72" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Density altitude vs performance" subtitle="Distance requirement by DA">
              <div className="h-[170px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={daSweep} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid stroke="#172335" strokeDasharray="3 3" />
                    <XAxis dataKey="x" tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                    <YAxis tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} />
                    <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `${Number(v).toLocaleString()} ft DA`} />
                    <Line type="monotone" dataKey="factored" stroke="#8b7cff" strokeWidth={2} dot={false} name="Factored" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <Panel title="Runway length vs requirement" subtitle="Required distance against available length">
            <div className="h-[170px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lengthSweep} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#172335" strokeDasharray="3 3" />
                  <XAxis dataKey="x" tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <YAxis tick={chartAxis} tickLine={false} axisLine={{ stroke: '#243650' }} />
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `${Number(v).toLocaleString()} m runway`} />
                  <ReferenceLine y={requiredM} stroke="#38e0f0" strokeDasharray="4 4" label={{ value: 'Required', fill: '#38e0f0', fontSize: 9 }} />
                  <ReferenceLine x={runway.lengthM} stroke="#2fd48a" label={{ value: 'Current', fill: '#2fd48a', fontSize: 9 }} />
                  <Line type="monotone" dataKey="factored" stroke="#4b5c72" strokeWidth={1.5} dot={false} name="Requirement" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>

        <div className="space-y-3">
          <Panel title="Performance impact" subtitle="Multiplier applied to the reference distance" noPad>
            <div className="divide-y divide-panel-edge/50">
              {result.breakdown.map((b) => (
                <div key={b.label} className="px-3 py-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-300">{b.label}</span>
                    <span className="mono text-[11px] text-avia-cyan">×{b.factor.toFixed(2)}</span>
                  </div>
                  <div className="text-[9.5px] leading-tight text-slate-500">{b.note}</div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Warnings & guidance" subtitle={`${result.warnings.length} active`}>
            {result.warnings.length === 0 ? (
              <p className="text-[11px] text-avia-green">No performance warnings for the current configuration.</p>
            ) : (
              <ul className="space-y-1.5">
                {result.warnings.map((w) => (
                  <li key={w} className="rounded border border-avia-amber/40 bg-avia-amber/5 px-2 py-1.5 text-[10.5px] leading-snug text-avia-amber">
                    {w}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2">
              <DataRow label="Crosswind guidance" value={`${result.crosswindGuidanceKt} kt`} />
              <DataRow label="V speeds" value={
                qi.mode === 'takeoff'
                  ? `Vr ${result.vSpeeds.vr} kt`
                  : `Vref ${result.vSpeeds.vref} / Vapp ${result.vSpeeds.vapp} kt`
              } />
              <DataRow label="Reference basis" value={`${qi.mode === 'takeoff' ? type.perf.refTakeoffGroundRollM : type.perf.refLandingGroundRollM} m`} />
            </div>
          </Panel>

          <Panel title="Method & assumptions" subtitle="Documented simplified model">
            <div className="space-y-2 text-[10px] leading-relaxed text-slate-400">
              <p>
                <span className="text-slate-200">Pressure altitude</span> h = elevation + 30 · (1013.25 − QNH).
              </p>
              <p>
                <span className="text-slate-200">Density altitude</span> DA = PA + 120 · (OAT − ISA<sub>PA</sub>), with
                ISA temperature 15 °C − 1.9812 °C per 1,000 ft.
              </p>
              <p>
                <span className="text-slate-200">Wind</span> headwind = V · cos(δ), crosswind = V · sin(δ), δ = wind
                direction − runway heading.
              </p>
              <p>
                <span className="text-slate-200">Distance</span> = reference distance × (W/Wref)<sup>2.2–2.6</sup> ×
                density factor × slope factor × surface factor × wind factor. Takeoff adds an airborne segment;
                landing applies a 1.15–1.25 factor.
              </p>
              <p className="text-amber-200/70">
                These are illustrative engineering estimates — not certified aircraft performance data.
              </p>
            </div>
          </Panel>
        </div>
      </div>

      <Panel
        title="Scenario comparison"
        subtitle="Up to three scenarios computed against the same runway and aircraft"
        actions={
          <>
            <button className="btn btn-sm" onClick={addComparison} disabled={comparisons.length >= 3}>
              Add scenario
            </button>
          </>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="text-[9.5px] uppercase tracking-wider text-slate-500">
                <th className="px-2 py-1.5 font-medium">Scenario</th>
                <th className="px-2 py-1.5 font-medium">OAT °C</th>
                <th className="px-2 py-1.5 font-medium">Wind component</th>
                <th className="px-2 py-1.5 font-medium">Surface</th>
                <th className="px-2 py-1.5 font-medium">Weight</th>
                <th className="px-2 py-1.5 text-right font-medium">Distance</th>
                <th className="px-2 py-1.5 text-right font-medium">Margin</th>
                <th className="px-2 py-1.5 text-right font-medium">Utilisation</th>
                <th className="px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {comparisonResults.map(({ scenario, result: r }) => (
                <tr key={scenario.id} className="border-t border-panel-edge/50">
                  <td className="px-2 py-1.5">
                    <span className="mono text-[11px] font-semibold text-slate-200">{scenario.name}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      className="input w-16 py-0.5 text-[11px]"
                      type="number"
                      value={scenario.temperatureC}
                      onChange={(e) => setComparison(scenario.id, { temperatureC: Number(e.target.value) })}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      className="input w-20 py-0.5 text-[11px]"
                      type="number"
                      value={scenario.headwindKt}
                      onChange={(e) => setComparison(scenario.id, { headwindKt: Number(e.target.value) })}
                    />
                    <span className="ml-1 text-[9px] text-slate-500">kt</span>
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      className="select w-24 py-0.5 text-[10px]"
                      value={scenario.surface}
                      onChange={(e) =>
                        setComparison(scenario.id, { surface: e.target.value as typeof scenario.surface })
                      }
                    >
                      <option value="dry">Dry</option>
                      <option value="wet">Wet</option>
                      <option value="contaminated">Contaminated</option>
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      className="input w-20 py-0.5 text-[11px]"
                      type="number"
                      value={scenario.weightKg}
                      onChange={(e) => setComparison(scenario.id, { weightKg: Number(e.target.value) })}
                    />
                  </td>
                  <td className="mono px-2 py-1.5 text-right text-[11px] text-slate-200">
                    {Math.round(r.factoredDistanceM).toLocaleString()} m
                  </td>
                  <td
                    className={`mono px-2 py-1.5 text-right text-[11px] ${
                      r.marginM < 0 ? 'text-avia-red' : 'text-avia-green'
                    }`}
                  >
                    {Math.round(r.marginM).toLocaleString()} m
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <Badge tone={r.utilizationPct > 100 ? 'red' : r.utilizationPct > 85 ? 'amber' : 'green'}>
                      {Math.round(r.utilizationPct)}%
                    </Badge>
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <button className="btn btn-sm" onClick={() => removeComparison(scenario.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          {comparisonResults.map(({ scenario, result: r }) => (
            <div key={scenario.id} className="rounded border border-panel-edge bg-navy-900/50 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-200">{scenario.name}</span>
                <span className="mono text-[10px] text-slate-500">DA {Math.round(r.densityAltitudeFt).toLocaleString()} ft</span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-2 text-[10px] text-slate-400">
                <span>Headwind {Math.round(r.headwindKt)} kt</span>
                <span>Crosswind {Math.round(Math.abs(r.crosswindKt))} kt</span>
                <span>Surface ×{r.surfaceMultiplier.toFixed(2)}</span>
                <span>{r.warnings.length} warning(s)</span>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function RunwayDiagram({
  designator,
  reciprocal,
  lengthM,
  widthM,
  requiredM,
  headwindKt,
  crosswindKt,
  windDir,
  windSpeed,
  mode,
}: {
  designator: string;
  reciprocal: string;
  lengthM: number;
  widthM: number;
  requiredM: number;
  headwindKt: number;
  crosswindKt: number;
  windDir: number;
  windSpeed: number;
  mode: 'takeoff' | 'landing';
}) {
  const x0 = 70;
  const x1 = 730;
  const w = x1 - x0;
  const ratio = Math.min(1.15, requiredM / lengthM);
  const overlay = w * ratio;

  return (
    <svg viewBox="0 0 800 240" className="h-[240px] w-full">
      <rect width={800} height={240} fill="#05080f" rx={4} />
      {/* Direction arrow */}
      <g>
        <line x1={x0} y1={150} x2={x1} y2={150} stroke="#1c2b44" strokeWidth={1} strokeDasharray="4 6" />
        <polygon points={`${x0 + 8},145 ${x0 + 8},155 ${x0 - 8},150`} fill="#38e0f0" />
        <text x={x0} y={168} fill="#38e0f0" fontSize={9} className="mono">
          {mode.toUpperCase()} DIRECTION
        </text>
        <text x={x1} y={168} textAnchor="end" fill="#64748b" fontSize={9} className="mono">
          {lengthM} m × {widthM} m
        </text>
      </g>

      {/* Runway */}
      <rect x={x0} y={72} width={w} height={44} fill="#2a3548" stroke="#4a5a72" />
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={`t1-${i}`} x={x0 + 8 + i * 10} y={84} width={5} height={20} fill="#dbe4f0" />
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={`t2-${i}`} x={x1 - 15 - i * 10} y={84} width={5} height={20} fill="#dbe4f0" />
      ))}
      {Array.from({ length: Math.floor(w / 40) }, (_, i) => (
        <rect key={`c-${i}`} x={x0 + 30 + i * 40} y={93} width={20} height={2} fill="#c9d4e3" opacity={0.7} />
      ))}
      <text x={x0 + 34} y={64} fill="#e2ecf9" fontSize={15} fontWeight={700} className="mono">
        {designator}
      </text>
      <text x={x1 - 34} y={64} textAnchor="end" fill="#e2ecf9" fontSize={15} fontWeight={700} className="mono">
        {reciprocal}
      </text>

      {/* Required distance overlay */}
      <rect x={x0} y={72} width={Math.min(w, overlay)} height={44} fill={ratio > 1 ? '#f04a55' : '#38e0f0'} opacity={0.22} />
      <line x1={x0 + Math.min(w, overlay)} y1={68} x2={x0 + Math.min(w, overlay)} y2={120} stroke={ratio > 1 ? '#f04a55' : '#38e0f0'} strokeWidth={2} />
      <text
        x={Math.min(x1 - 4, x0 + Math.min(w, overlay) + 6)}
        y={86}
        textAnchor={x0 + overlay > x1 - 100 ? 'end' : 'start'}
        fill={ratio > 1 ? '#f04a55' : '#38e0f0'}
        fontSize={9}
        className="mono"
      >
        {Math.round(requiredM).toLocaleString()} m
      </text>

      {/* Aircraft position */}
      <g transform={`translate(${x0 + 22} 94)`}>
        <path d="M0,-14 L3,-4 L13,3 L13,6 L3,4 L2,10 L6,13 L6,15 L0,13 L-6,15 L-6,13 L-2,10 L-3,4 L-13,6 L-13,3 L-3,-4 Z" fill="#f5a524" />
      </g>

      {/* Wind indicator */}
      <g transform={`translate(690 32)`}>
        <circle r={20} fill="#0a1120" stroke="#243650" />
        <g transform={`rotate(${windDir})`}>
          <line x1={0} y1={12} x2={0} y2={-12} stroke="#38e0f0" strokeWidth={2} />
          <polygon points="0,-16 -4,-9 4,-9" fill="#38e0f0" />
        </g>
        <text x={0} y={38} textAnchor="middle" fill="#8ba3bd" fontSize={8.5} className="mono">
          {windDir.toString().padStart(3, '0')}°/{windSpeed}kt
        </text>
      </g>

      <g transform="translate(30 205)">
        <text x={0} y={0} fill="#64748b" fontSize={9} className="mono">
          HEADWIND {headwindKt.toFixed(0)} kt · CROSSWIND {Math.abs(crosswindKt).toFixed(0)} kt · REMAINING{' '}
          {Math.round(lengthM - requiredM).toLocaleString()} m
        </text>
      </g>
    </svg>
  );
}
