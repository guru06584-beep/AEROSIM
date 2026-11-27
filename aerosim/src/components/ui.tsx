import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'cyan' | 'green' | 'amber' | 'red' | 'blue' | 'violet';

const TONE_TEXT: Record<Tone, string> = {
  neutral: 'text-slate-300',
  cyan: 'text-avia-cyan',
  green: 'text-avia-green',
  amber: 'text-avia-amber',
  red: 'text-avia-red',
  blue: 'text-avia-blue',
  violet: 'text-avia-violet',
};

const TONE_BG: Record<Tone, string> = {
  neutral: 'border-slate-600/40 bg-slate-500/10 text-slate-300',
  cyan: 'border-avia-cyan/40 bg-avia-cyan/10 text-avia-cyan',
  green: 'border-avia-green/40 bg-avia-green/10 text-avia-green',
  amber: 'border-avia-amber/40 bg-avia-amber/10 text-avia-amber',
  red: 'border-avia-red/40 bg-avia-red/10 text-avia-red',
  blue: 'border-avia-blue/40 bg-avia-blue/10 text-avia-blue',
  violet: 'border-avia-violet/40 bg-avia-violet/10 text-avia-violet',
};

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className = '',
  bodyClassName = '',
  noPad = false,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  noPad?: boolean;
}) {
  return (
    <section className={`panel flex min-h-0 flex-col ${className}`}>
      {(title || actions) && (
        <header className="panel-head">
          <div className="min-w-0">
            {title && <h2 className="kicker text-slate-300">{title}</h2>}
            {subtitle && <p className="mt-0.5 truncate text-[11px] text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={`min-h-0 flex-1 ${noPad ? '' : 'p-3'} ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${TONE_BG[tone]}`}
    >
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  unit,
  tone = 'neutral',
  hint,
  size = 'md',
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: Tone;
  hint?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass = size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-base' : 'text-xl';
  return (
    <div className="min-w-0">
      <div className="kicker truncate">{label}</div>
      <div className={`mono mt-1 flex items-baseline gap-1 font-semibold leading-none ${sizeClass} ${TONE_TEXT[tone]}`}>
        <span className="truncate">{value}</span>
        {unit && <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">{unit}</span>}
      </div>
      {hint && <div className="mt-1 truncate text-[10px] text-slate-500">{hint}</div>}
    </div>
  );
}

export function DataRow({
  label,
  value,
  tone,
  mono = true,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: Tone;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-panel-edge/50 py-1.5 last:border-0">
      <span className="text-[11px] text-slate-400">{label}</span>
      <span className={`text-right text-[11.5px] ${mono ? 'mono' : ''} ${tone ? TONE_TEXT[tone] : 'text-slate-200'}`}>
        {value}
      </span>
    </div>
  );
}

export function ProgressBar({
  value,
  max = 100,
  tone = 'cyan',
  height = 6,
}: {
  value: number;
  max?: number;
  tone?: Tone;
  height?: number;
}) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  const colors: Record<Tone, string> = {
    neutral: 'bg-slate-400',
    cyan: 'bg-avia-cyan',
    green: 'bg-avia-green',
    amber: 'bg-avia-amber',
    red: 'bg-avia-red',
    blue: 'bg-avia-blue',
    violet: 'bg-avia-violet',
  };
  return (
    <div className="w-full overflow-hidden rounded-full bg-navy-800" style={{ height }}>
      <div className={`h-full rounded-full transition-[width] duration-300 ${colors[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[10px] leading-tight text-slate-500">{hint}</span>}
    </label>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <input
          className="input pr-9"
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isNaN(next)) return;
            const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, next));
            onChange(clamped);
          }}
        />
        {unit && (
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
            {unit}
          </span>
        )}
      </div>
    </Field>
  );
}

export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
  tone = 'cyan',
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (value: number) => string;
  tone?: Tone;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="label mb-0">{label}</span>
        <span className={`mono text-[11px] ${TONE_TEXT[tone]}`}>{format ? format(value) : value}</span>
      </div>
      <input
        type="range"
        className="w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label}>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  tone = 'cyan',
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  tone?: Tone;
}) {
  const colors: Record<Tone, string> = {
    neutral: 'bg-slate-400',
    cyan: 'bg-avia-cyan',
    green: 'bg-avia-green',
    amber: 'bg-avia-amber',
    red: 'bg-avia-red',
    blue: 'bg-avia-blue',
    violet: 'bg-avia-violet',
  };
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-2 rounded border border-panel-edge bg-navy-900 px-2 py-1.5 text-left text-[11px] text-slate-300 transition hover:border-avia-blue/50"
    >
      <span>{label}</span>
      <span className={`relative h-4 w-8 rounded-full transition-colors ${checked ? colors[tone] : 'bg-navy-700'}`}>
        <span
          className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 px-6 py-8 text-center">
      <div className="grid h-9 w-9 place-items-center rounded-full border border-panel-edge bg-navy-800">
        <span className="h-1.5 w-1.5 rounded-full bg-avia-cyan" />
      </div>
      <p className="text-xs font-semibold text-slate-200">{title}</p>
      <p className="max-w-sm text-[11px] leading-relaxed text-slate-500">{body}</p>
      {action}
    </div>
  );
}

export function SectionTitle({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">{children}</h3>
      {note && <span className="text-[10px] text-slate-500">{note}</span>}
    </div>
  );
}

export function KeyValueGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-2">{children}</div>;
}

export { TONE_TEXT, TONE_BG };
