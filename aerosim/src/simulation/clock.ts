export const FIXED_DT = 0.1;
export const SPEED_OPTIONS = [0.5, 1, 2, 5, 10] as const;

/**
 * Fixed-timestep accumulator. The render loop feeds real time in and receives
 * a whole number of fixed simulation steps out, so physics is deterministic
 * for a given input sequence regardless of frame rate.
 */
export class FixedStepAccumulator {
  private accumulator = 0;
  private readonly dt: number;
  private readonly maxStepsPerCall: number;

  constructor(dt: number = FIXED_DT, maxStepsPerCall = 60) {
    this.dt = dt;
    this.maxStepsPerCall = maxStepsPerCall;
  }

  /** Returns how many fixed steps to run for `realSeconds * speed`. */
  advance(realSeconds: number, speed: number): number {
    this.accumulator += Math.min(0.5, Math.max(0, realSeconds)) * speed;
    let steps = 0;
    while (this.accumulator >= this.dt && steps < this.maxStepsPerCall) {
      this.accumulator -= this.dt;
      steps++;
    }
    if (steps === this.maxStepsPerCall) this.accumulator = 0;
    return steps;
  }

  reset(): void {
    this.accumulator = 0;
  }
}

export function formatSimTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${sec
    .toString()
    .padStart(2, '0')}`;
}

export function formatClockStamp(seconds: number): string {
  const base = 6 * 3600;
  return formatSimTime(base + seconds);
}
