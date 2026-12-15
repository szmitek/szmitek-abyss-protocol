import type { Vec } from './types.ts';

export type LineSegment = { from: Vec; to: Vec; width: number; tone: 'base' | 'primary' | 'secondary' | 'surface' };
export const point = (x: number, y: number) => ({ x, y });
export const offset = (base: Vec, x: number, y: number) => point(base.x + x, base.y + y);

// Two equal rigid links with a fixed endpoint. Pick the elbow or knee side explicitly.
export function joint(a: Vec, b: Vec, length: number, side: 1 | -1) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const height = side * Math.sqrt(Math.max(0, length ** 2 - d ** 2 / 4)) / d;
  return point((a.x + b.x) / 2 - dy * height, (a.y + b.y) / 2 + dx * height);
}
