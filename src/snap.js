import { SIZES } from './house.js';
import { nearestOnLine } from './walls.js';

const DIGITS = 1e6;
const EPS = 1e-9;
const STRAIGHTEN_DEGREES = 6;

// Adding 0 turns -0 into 0.
const round = (value) => Math.round(value * DIGITS) / DIGITS + 0;
const onGrid = (value) => Math.round(value / SIZES.grid) * SIZES.grid;
const distance = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const result = (x, z, kind) => ({ x: round(x), z: round(z), kind });

// The wall end nearest to `raw` within `tolerance`. Ends at `from` are skipped,
// so a short drag doesn't snap back to where it started.
function nearestEnd(raw, walls, tolerance, from) {
  let best = null;
  let bestGap = Infinity;
  for (const wall of walls) {
    for (const end of [wall.a, wall.b]) {
      if (from && distance(end, from) <= EPS) continue;
      const gap = distance(end, raw);
      if (gap <= tolerance && gap < bestGap) {
        best = end;
        bestGap = gap;
      }
    }
  }
  return best;
}

// The wall nearest to `raw` within `tolerance`, and the point on it.
function nearestWallPoint(raw, walls, tolerance) {
  let best = null;
  let bestGap = Infinity;
  for (const wall of walls) {
    const { along, gap } = nearestOnLine(raw, wall.a, wall.b);
    if (gap <= tolerance && gap < bestGap) {
      best = { wall, along };
      bestGap = gap;
    }
  }
  if (!best) return null;
  const { wall, along } = best;
  const { a, b } = wall;
  // On a horizontal or vertical wall, round along the wall but stay between its ends.
  if (Math.abs(a.z - b.z) <= EPS) {
    const [low, high] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    return { x: Math.min(high, Math.max(low, onGrid(raw.x))), z: a.z };
  }
  if (Math.abs(a.x - b.x) <= EPS) {
    const [low, high] = [Math.min(a.z, b.z), Math.max(a.z, b.z)];
    return { x: a.x, z: Math.min(high, Math.max(low, onGrid(raw.z))) };
  }
  const length = distance(a, b);
  return { x: a.x + ((b.x - a.x) / length) * along, z: a.z + ((b.z - a.z) / length) * along };
}

// `raw` pulled onto the nearest 45-degree line through `from`, if it is within
// 6 degrees of one. Both changes of a diagonal are equal multiples of the grid.
// Returns null when `raw` is not close to a step.
function straighten(raw, from) {
  const dx = raw.x - from.x;
  const dz = raw.z - from.z;
  if (dx === 0 && dz === 0) return null;
  const angle = (Math.atan2(Math.abs(dz), Math.abs(dx)) * 180) / Math.PI;
  const step = Math.round(angle / 45) * 45;
  if (Math.abs(angle - step) > STRAIGHTEN_DEGREES + EPS) return null;
  const sx = Math.sign(dx);
  const sz = Math.sign(dz);
  if (step === 0) return { dir: { x: sx, z: 0 }, point: { x: from.x + onGrid(Math.abs(dx)) * sx, z: from.z } };
  if (step === 90) return { dir: { x: 0, z: sz }, point: { x: from.x, z: from.z + onGrid(Math.abs(dz)) * sz } };
  const change = onGrid((Math.abs(dx) + Math.abs(dz)) / 2);
  return { dir: { x: sx, z: sz }, point: { x: from.x + change * sx, z: from.z + change * sz } };
}

// Where the line through `from` along `dir` crosses `wall`, or null.
function crossWall(from, dir, wall) {
  const wx = wall.b.x - wall.a.x;
  const wz = wall.b.z - wall.a.z;
  const turn = dir.x * wz - dir.z * wx;
  if (Math.abs(turn) <= EPS * Math.hypot(dir.x, dir.z) * Math.hypot(wx, wz)) return null;
  const dx = wall.a.x - from.x;
  const dz = wall.a.z - from.z;
  const t = (dx * wz - dz * wx) / turn;
  const s = (dx * dir.z - dz * dir.x) / turn;
  if (s < -EPS || s > 1 + EPS) return null;
  return { x: from.x + dir.x * t, z: from.z + dir.z * t };
}

// The crossing of a straightened line with a wall nearest to `raw`, within `tolerance`.
function nearestCrossing(raw, from, dir, walls, tolerance) {
  let best = null;
  let bestGap = Infinity;
  for (const wall of walls) {
    const at = crossWall(from, dir, wall);
    if (!at) continue;
    const gap = distance(at, raw);
    if (gap <= tolerance && gap < bestGap) {
      best = at;
      bestGap = gap;
    }
  }
  return best;
}

// Where a rough pointer position lands: on a wall end, then on a wall, then on
// the grid. With `from`, a line within 6 degrees of a 45-degree step is straightened.
export function snapPoint(raw, walls, { tolerance, from = null }) {
  const end = nearestEnd(raw, walls, tolerance, from);
  if (end) return result(end.x, end.z, 'end');

  const straight = from ? straighten(raw, from) : null;
  if (straight) {
    const at = nearestCrossing(raw, from, straight.dir, walls, tolerance);
    if (at) return result(at.x, at.z, 'wall');
  }

  const onWall = nearestWallPoint(raw, walls, tolerance);
  if (onWall) return result(onWall.x, onWall.z, 'wall');

  const point = straight ? straight.point : { x: onGrid(raw.x), z: onGrid(raw.z) };
  return result(point.x, point.z, 'grid');
}
