import { SIZES, distance, onGrid, pointOnWall } from './house.js';
import { isSamePoint, isStraight, nearestOnLine } from './walls.js';

// Decides where points land while drawing. Walls have thickness, so ends that
// miss each other by a little look joined when they aren't, and the house stays open for a
// reason nobody can see. So an end that would land that close to a wall joins it instead.

const DIGITS = 1e6;
const EPS = 1e-9;
const STRAIGHTEN_DEGREES = 6;
// Walls can touch, corner to corner, with their ends this far apart.
const hiddenGap = (thickness) => thickness * Math.SQRT2 + 1e-6;
// A wall that starts on another one leaves it within this length, so there is no gap to hide.
const SHORT = 1;

// Adding 0 turns -0 into 0.
const round = (value) => Math.round(value * DIGITS) / DIGITS + 0;
const result = (x, z, kind) => ({ x: round(x), z: round(z), kind });

// The wall end nearest to `raw` within `tolerance`. Ends at `starts` are skipped,
// so a short drag doesn't snap back to where it started.
function nearestEnd(raw, walls, tolerance, starts) {
  let best = null;
  let bestGap = Infinity;
  for (const wall of walls) {
    for (const end of [wall.a, wall.b]) {
      if (starts.some((start) => distance(end, start) <= EPS)) continue;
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
  return { ...onWall(raw, best), wall: best.wall };
}

function onWall(raw, { wall: { a, b }, along }) {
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
      best = { ...at, wall };
      bestGap = gap;
    }
  }
  return best;
}

// Where `point` joins one of `walls` within `reach`, or null: a wall end, else where the
// straightened line crosses a wall, else the nearest wall.
function joinNear(point, walls, reach, { from, dir, starts, thickness }) {
  const end = nearestEnd(point, walls, reach, starts);
  if (end) return result(end.x, end.z, 'end');
  const at = (dir && nearestCrossing(point, from, dir, walls, reach)) ?? nearestWallPoint(point, walls, reach);
  if (!at) return null;
  // A step of less than a wall's thickness beside its end can't be seen either.
  const corner = nearestEnd(at, [at.wall], thickness + EPS, starts);
  return corner && distance(corner, at) > EPS ? result(corner.x, corner.z, 'end') : result(at.x, at.z, 'wall');
}

const isOn = (point, walls) => walls.some(({ a, b }) => isStraight(point, a, b));

// Without the walls that a short wall to `point` starts on. Joining it to them would pull it
// back to its start.
const leaving = (walls, point, starts) => walls.filter(({ a, b }) =>
  !starts.some((start) => distance(start, point) < SHORT - EPS && isStraight(start, a, b)));

// Where a rough pointer position lands: on a wall end, then on a wall, then on the grid, but
// never on the grid so close to a wall that it would look joined.
//   tolerance  how far it reaches for walls, in feet. Walls it would seem to touch are always in reach
//   from       where the line starts. Within 6 degrees of a 45-degree step it is straightened
//   starts     every point that a wall to this one starts from, by default `from`
//   guides     walls of the floor below, which it joins unless that leaves a gap to `walls`
export function snapPoint(raw, walls, { tolerance, from = null, starts = from ? [from] : [], guides = [], thickness = SIZES.wallThickness }) {
  const gap = hiddenGap(thickness);
  const straight = from ? straighten(raw, from) : null;
  const line = { from, dir: straight?.dir, starts, thickness };
  const all = guides.length > 0 ? [...walls, ...guides] : walls;
  const grid = straight?.point ?? { x: onGrid(raw.x), z: onGrid(raw.z) };
  const at = joinNear(raw, all, tolerance, line)
    ?? joinNear(raw, leaving(all, raw, starts), gap, line)
    ?? joinNear(grid, leaving(all, grid, starts), gap, line)
    ?? result(grid.x, grid.z, 'grid');
  if (guides.length === 0 || isOn(at, walls)) return at;
  return joinNear(at, leaving(walls, at, starts), gap, line) ?? at;
}

// The corners of a room drawn from one point to another, moved so that all four join the
// walls they would otherwise only seem to touch.
export function snapRoom(start, end, walls, guides = [], thickness = SIZES.wallThickness) {
  const gap = hiddenGap(thickness);
  const [xs, zs] = [[end.x, start.x], [end.z, start.z]];
  // The corner under the pointer comes first and the one it started from last. Moving one
  // also moves its neighbours, so this goes round again. A few rounds settle all but odd plans.
  for (let round = 0; round < 4; round += 1) {
    let isSettled = true;
    for (const [i, j] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      const corner = { x: xs[i], z: zs[j] };
      if (isOn(corner, walls)) continue;
      const line = { starts: [], thickness };
      const at = joinNear(corner, walls, gap, line) ?? (isOn(corner, guides) ? null : joinNear(corner, guides, gap, line));
      if (!at) continue;
      [xs[i], zs[j], isSettled] = [at.x, at.z, false];
    }
    if (isSettled) break;
  }
  return [{ x: xs[1], z: zs[1] }, { x: xs[0], z: zs[0] }];
}

// The loose ends of `walls` that new `lines` would pass or end beside with a gap that can't be
// seen. Each has the point `to` which it has to move to join the line, and the wall's `far` end.
export function looseEndsBeside(lines, walls, thickness = SIZES.wallThickness) {
  const gap = hiddenGap(thickness);
  const found = [];
  const isEnd = (point, [a, b]) => isSamePoint(point, a) || isSamePoint(point, b);
  for (const wall of walls) {
    const { a, b } = wall;
    // Other than the wall itself, when it is one of the lines.
    const others = lines.filter((line) => !(isEnd(a, line) && isEnd(b, line)));
    for (const [from, other] of [[a, b], [b, a]]) {
      const line = others.find((ends) => nearestOnLine(from, ...ends).gap <= gap);
      if (!line || others.some((ends) => isStraight(from, ...ends))) continue;
      if (walls.some((next) => next !== wall && isEnd(from, [next.a, next.b]))) continue;
      const far = found.find((end) => end.from === other)?.to ?? other;
      // A short wall that stands on the line is joined to it already.
      if (distance(far, from) < SHORT - EPS && isStraight(far, ...line)) continue;
      const ahead = crossWall(far, { x: from.x - far.x, z: from.z - far.z }, { a: line[0], b: line[1] });
      const isAhead = ahead && distance(ahead, from) <= gap;
      // Turning a wall that the line starts or ends on would part them.
      if (!isAhead && line.some((end) => isStraight(end, a, b) && !isSamePoint(end, far))) continue;
      const to = isAhead ? ahead : pointOnWall({ a: line[0], b: line[1] }, nearestOnLine(from, ...line).along);
      // A wall that would get too short stays as it is.
      if (distance(far, to) >= thickness - EPS) found.push({ from, to: { x: round(to.x), z: round(to.z) }, far });
    }
  }
  return found;
}
