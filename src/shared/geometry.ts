export type Point = { x: number; y: number };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const WORLD = { width: 960, height: 560 };
export const DOCK: Point = { x: 156, y: 346 };
export const DIRECTION: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};
