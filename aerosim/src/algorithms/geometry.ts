import type { Vec2 } from '../types';

export const DEG = Math.PI / 180;

export function headingUnit(deg: number): Vec2 {
  const r = deg * DEG;
  return { x: Math.sin(r), y: Math.cos(r) };
}

/** Unit vector 90° clockwise from `u` (to the right of the direction of travel). */
export function perpRight(u: Vec2): Vec2 {
  return { x: u.y, y: -u.x };
}

export const v = {
  add: (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y }),
  sub: (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y }),
  scale: (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k }),
  dot: (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y,
  len: (a: Vec2): number => Math.hypot(a.x, a.y),
  dist: (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y),
  norm: (a: Vec2): Vec2 => {
    const l = Math.hypot(a.x, a.y);
    return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
  },
  lerp: (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }),
};

export function normalizeHeading(deg: number): number {
  const h = deg % 360;
  return h < 0 ? h + 360 : h;
}

export function headingFromVec(p: Vec2): number {
  return normalizeHeading((Math.atan2(p.x, p.y) * 180) / Math.PI);
}

export function angleDelta(a: number, b: number): number {
  let d = normalizeHeading(a - b);
  if (d > 180) d -= 360;
  return d;
}

export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = v.sub(b, a);
  const l2 = ab.x * ab.x + ab.y * ab.y;
  if (l2 === 0) return v.dist(p, a);
  let t = v.dot(v.sub(p, a), ab) / l2;
  t = Math.max(0, Math.min(1, t));
  return v.dist(p, v.lerp(a, b, t));
}

/** Liang–Barsky: does segment a→b enter the axis-aligned box? */
function segmentHitsBox(a: Vec2, b: Vec2, halfL: number, halfW: number): boolean {
  const d = v.sub(b, a);
  let t0 = 0;
  let t1 = 1;
  const p = [-d.x, d.x, -d.y, d.y];
  const q = [a.x + halfL, halfL - a.x, a.y + halfW, halfW - a.y];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/**
 * Does a segment intersect a rotated rectangle (a runway footprint)?
 * Both vectors are converted into the rectangle's own frame first.
 */
export function segmentIntersectsOrientedRect(
  a: Vec2,
  b: Vec2,
  centre: Vec2,
  headingDeg: number,
  halfLength: number,
  halfWidth: number,
): boolean {
  const u = headingUnit(headingDeg);
  const n = perpRight(u);
  const rel = (p: Vec2): Vec2 => {
    const d = v.sub(p, centre);
    return { x: v.dot(d, u), y: v.dot(d, n) };
  };
  return segmentHitsBox(rel(a), rel(b), halfLength, halfWidth);
}

export function polylineLength(points: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += v.dist(points[i - 1], points[i]);
  return total;
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonCentroid(poly: Vec2[]): Vec2 {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

export function rectPolygon(centre: Vec2, along: Vec2, alongLen: number, across: Vec2, acrossLen: number): Vec2[] {
  const a = v.scale(along, alongLen / 2);
  const c = v.scale(across, acrossLen / 2);
  return [
    v.sub(v.sub(centre, a), c),
    v.add(v.sub(centre, a), c),
    v.add(v.add(centre, a), c),
    v.sub(v.add(centre, a), c),
  ];
}

/** Rotate a runway centreline by a small amount to produce a runway strip polygon. */
export function runwayStrip(runway: { start: Vec2; end: Vec2; widthM: number }): Vec2[] {
  const dir = v.norm(v.sub(runway.end, runway.start));
  const n = perpRight(dir);
  const half = v.scale(n, runway.widthM / 2);
  return [v.add(runway.start, half), v.add(runway.end, half), v.sub(runway.end, half), v.sub(runway.start, half)];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
