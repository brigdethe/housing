import clipping from 'polygon-clipping';
import { stairFootprint } from './house.js';
import { findOutlines, polygonArea } from './rooms.js';

// Wall coordinates are rounded to millionths of a foot.
const EPS = 2e-6;
const point = ([x, z]) => ({ x, z });
const polygon = (loop) => [[...loop, loop[0]].map(({ x, z }) => [x, z])];
const outlines = new WeakMap();

function footprint(walls) {
  if (!outlines.has(walls)) outlines.set(walls, findOutlines(walls).map(polygon));
  return outlines.get(walls);
}

export function difference(shape, below) {
  if (!shape.length || !below.length) return shape;
  return clipping.difference(shape, below).filter(([ring]) => {
    const perimeter = ring.slice(1).reduce((sum, [x, z], i) =>
      sum + Math.hypot(x - ring[i][0], z - ring[i][1]), 0);
    return polygonArea(ring.map(point)) > EPS * perimeter / 2;
  });
}

function edges(shape) {
  return shape.flatMap((poly) => poly.flatMap((ring) =>
    ring.slice(1).map((b, i) => [point(ring[i]), point(b)])));
}

// Split at every crossing, including both ends of coincident edges. Between
// cuts the whole interval is inside or outside. Work in feet along the wall.
function outside([a, b], boundary, linesOnly = false) {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = (b.x - a.x) / length;
  const dz = (b.z - a.z) / length;
  const at = (s) => ({ x: a.x + dx * s, z: a.z + dz * s });
  const along = (p) => (p.x - a.x) * dx + (p.z - a.z) * dz;
  const side = (p) => {
    const offset = (p.z - a.z) * dx - (p.x - a.x) * dz;
    return Math.abs(offset) <= EPS ? 0 : offset;
  };
  const crossings = [];
  const spans = [];
  for (const [p, q] of boundary) {
    const u = side(p);
    const v = side(q);
    if (u === 0 && v === 0) {
      spans.push([along(p), along(q)].sort((x, y) => x - y));
    } else if ((u > 0) !== (v > 0) && !linesOnly) {
      crossings.push(along(p) + (along(q) - along(p)) * u / (u - v));
    }
  }
  const cuts = [0, length, ...[...crossings, ...spans.flat()].filter((s) => s > 0 && s < length)];
  cuts.sort((x, y) => x - y);
  const parts = [];
  for (let i = 1; i < cuts.length; i++) {
    const start = cuts[i - 1];
    const end = cuts[i];
    const mid = (start + end) / 2;
    if (end - start <= EPS || spans.some(([lo, hi]) => mid >= lo && mid <= hi)) continue;
    if (crossings.filter((s) => s > mid).length % 2 === 0) parts.push([at(start), at(end)]);
  }
  return parts;
}

export function unsupported(below, lines, area = []) {
  const boundary = edges(below);
  return { lines: lines.flatMap((line) => outside(line, boundary)), areas: difference(area, below) };
}

export function previewSupport(below, { walls = [], stairs }, room) {
  if (stairs) return unsupported(below, [], [polygon(stairFootprint(stairs))]);
  const area = room && walls.length >= 4 ? [polygon(walls.slice(0, 4).map(([a]) => a))] : [];
  return unsupported(below, walls, area);
}

// Only the part of a floor supported all the way to ground can carry the next.
// Once a valid outline is reached again, floors above can reuse their checks.
export function checkSupport(house, previous = []) {
  const levels = [];
  for (const [floor, { walls, wallThickness }] of house.floors.entries()) {
    const below = levels[floor - 1]?.base;
    const stairs = house.stairs.filter((s) => s.floor === floor);
    const old = previous[floor];
    if (old && old.walls === walls && old.wallThickness === wallThickness && old.below === below &&
        old.stairs.length === stairs.length && stairs.every((s, i) => s === old.stairs[i])) {
      levels.push(old);
      continue;
    }
    const shape = footprint(walls);
    const { lines, areas } = floor ? unsupported(below, walls.map(({ a, b }) => [a, b]), shape) : { lines: [], areas: [] };
    const flights = floor ? stairs.flatMap((s) =>
      difference([polygon(stairFootprint(s))], below).map((area) => ({ id: s.id, area }))) : [];
    const base = areas.length ? (below.length ? clipping.intersection(shape, below) : []) : shape;
    const invalid = Boolean(lines.length || areas.length || flights.length);
    levels.push({ floor, walls, wallThickness, below, stairs, shape, base, lines, areas, flights, invalid });
  }
  return levels;
}

// Legacy drawings may already have unsupported parts. Compare geometry,
// not counts or total area, so a repair cannot move the problem elsewhere.
export function newProblem(before, after) {
  return after.find((level, i) => {
    const old = before[i];
    if (!level.invalid || old === level) return false;
    if (!old?.invalid || difference(level.areas, old.areas).length) return true;
    if (level.lines.some((line) => outside(line, old.lines, true).length)) return true;
    return level.flights.some(({ id, area }) =>
      difference([area], old.flights.filter((s) => s.id === id).map((s) => s.area)).length);
  });
}
