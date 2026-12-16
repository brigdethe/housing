import { straightRun } from './edits.js';
import { LIMITS, pointOnWall } from './house.js';
import { spaces } from './spaces.js';
import { contents, centreOf } from './transforms.js';

const mid = (a, b) => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
const axes = ['x', 'z'];
const cross = (axis) => axis === 'x' ? 'z' : 'x';
const near = (a, b) => Math.abs(a - b) < 1e-6;
const shift = (p, delta) => ({ x: p.x + delta.x, z: p.z + delta.z });

// Build once per gesture. A moving part cannot attract itself. Exclude
// dependent room centres and the middles of walls stretching with a joint.
export function alignment(house, floor, part, moving = []) {
  const data = house.floors[floor];
  const group = part && part.kind !== 'end' ? contents(house, part) : null;
  const omitted = new Set([...(group?.walls ?? []), ...moving]);
  if (part?.kind === 'wall') {
    for (const wall of straightRun(data.walls, group.walls[0])) omitted.add(wall);
  }
  const joints = part?.kind === 'end' ? [part.point] : [...omitted].flatMap(({ a, b }) => [a, b]);
  const fixed = (p) => !joints.some((q) => near(p.x, q.x) && near(p.z, q.z));
  const points = [];
  const add = (kind, { x, z }) => points.push({ kind, x, z });
  for (const p of [...(data.columns ?? []), ...(house.floors[floor - 1]?.columns ?? [])]) {
    if (!group?.columns.includes(p)) add('column', p);
  }
  for (const o of data.openings) {
    const host = data.walls.find((w) => w.id === o.wallId);
    if (!group?.openings.includes(o) && !omitted.has(host)) add('opening', pointOnWall(host, o.offset));
  }
  for (const s of house.stairs) if (s.floor === floor && !group?.stairs.includes(s)) add('stairs', s);
  for (const { a, b } of data.walls) {
    if (fixed(a)) add('corner', a);
    if (fixed(b)) add('corner', b);
    if (fixed(a) && fixed(b)) add('wall', mid(a, b));
  }
  for (const room of spaces(data)) {
    if (room.box && room.points.every(fixed)) add('room', mid(room.box.right, room.box.down));
  }
  const anchors = group ? [centreOf(group, data)] : [];
  if (part?.kind === 'wall') anchors[0] = mid(group.walls[0].a, group.walls[0].b);
  if (group && ['group', 'room', 'balcony'].includes(part.kind)) {
    const bounds = [...group.walls, ...group.balconies].flatMap(({ a, b }) => [a, b]).concat(group.columns, group.stairs);
    if (bounds.length) {
      for (const fn of [Math.min, Math.max]) anchors.push({
        x: fn(...bounds.map((p) => p.x)), z: fn(...bounds.map((p) => p.z)),
      });
    }
  }
  return { points, anchors };
}

// Match coordinates independently. For a row of like features, consider
// bisecting a gap and repeating the nearest interval on either end.
export function align({ points, anchors }, raw, delta, reach, allowed = axes) {
  const result = { ...delta };
  const matches = {};
  for (const axis of allowed) {
    const other = cross(axis);
    let best = reach;
    for (const anchor of anchors) {
      const at = shift(anchor, raw);
      for (const p of points) {
        const gap = Math.abs(at[axis] - p[axis]);
        if (gap > best || (gap === best && matches[axis] &&
          Math.abs(at[other] - p[other]) >= Math.abs(at[other] - matches[axis].p[other]))) continue;
        result[axis] = p[axis] - anchor[axis];
        matches[axis] = { p, anchor };
        best = gap;
      }
    }
  }
  const intervals = [];
  for (const axis of allowed) {
    const other = cross(axis);
    const anchor = anchors[0];
    const at = shift(anchor, result);
    const rows = new Map();
    for (const p of points) {
      if (!near(p[other], at[other])) continue;
      if (!rows.has(p.kind)) rows.set(p.kind, new Set());
      rows.get(p.kind).add(p[axis]);
    }
    let best = reach;
    let interval;
    for (const row of rows.values()) {
      const list = [...row].sort((a, b) => a - b);
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1], b = list[i];
        for (const n of [(a + b) / 2, 2 * a - b, 2 * b - a]) {
          if (Math.abs(n) > LIMITS.reach) continue;
          const gap = Math.abs(n - anchor[axis] - raw[axis]);
          if (gap > best || Math.abs(n - a) < 1 || Math.abs(n - b) < 1 ||
              (matches[axis] && !near(at[axis], n)) ||
              (n < a && list[i - 2] > n) || (n > b && list[i + 1] < n)) continue;
          best = gap;
          const ordered = [n, a, b].sort((x, y) => x - y);
          interval = { n, ordered };
        }
      }
    }
    if (interval) {
      result[axis] = interval.n - anchor[axis];
      intervals.push({ axis, points: interval.ordered.map((n) => ({ ...at, [axis]: n })) });
      break;
    }
  }
  const guides = Object.values(matches).map(({ p, anchor }) => [shift(anchor, result), p]);
  return { result, guides, intervals };
}
