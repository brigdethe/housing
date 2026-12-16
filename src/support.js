import clipping from 'polygon-clipping';
import { accessoryCorners, distance, step, unit, stairFootprint } from './house.js';
import { nearestOnLine } from './walls.js';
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

// Clockwise boundaries have their outside to the left. Never grow another
// span from a span: each patch starts on the actual closed, grounded slab.
function projected(shape, walls, columns, balconies) {
  const bearing = walls.filter((w) => w.bearing);
  if (!shape.length || (!bearing.length && !columns.length)) return shape;
  const patches = [];
  for (const [a, b] of edges(shape)) {
    const direction = unit(a, b);
    const length = distance(a, b);
    const patch = (lo, hi, depth) => {
      const p = step(a, direction, lo, 0);
      const q = step(a, direction, hi, 0);
      patches.push(polygon([p, step(p, direction, 0, -depth), step(q, direction, 0, -depth), q]));
    };
    for (const wall of bearing) {
      const p = nearestOnLine(wall.a, a, b);
      const q = nearestOnLine(wall.b, a, b);
      if (p.gap <= EPS && q.gap <= EPS) patch(Math.min(p.along, q.along), Math.max(p.along, q.along), 3);
    }
    for (const column of columns) {
      const dx = column.x - a.x;
      const dz = column.z - a.z;
      const along = dx * direction.x + dz * direction.z;
      const depth = dx * direction.z - dz * direction.x;
      if (along < 0 || along > length || depth <= EPS || depth > 4 + EPS) continue;
      patch(Math.max(0, along - 2), Math.min(length, along + 2), depth);
    }
  }
  if (!patches.length) return shape;
  const added = clipping.union(patches);
  const decks = balconies.map((p) => polygon(accessoryCorners('balcony', p)));
  return clipping.union(shape, difference(added, decks));
}

// The entire side must coincide with an exterior edge. Drawing a deck
// never splits a wall or creates a room. The host side has no railing.
export function balconyEdges(walls, item) {
  const boundary = edges(footprint(walls));
  const sides = edges([polygon(accessoryCorners('balcony', item))]);
  const rails = sides.filter((line) => outside(line, boundary, true).length);
  const hosts = sides.filter((line) => !rails.includes(line));
  return { rails, hosts, attached: hosts.length > 0 };
}

// A host may span several wall pieces at a junction. A corner alone is not an attachment.
export function attachedTo(walls, deck, selected) {
  return balconyEdges(walls, deck).hosts.some(([a, b]) => selected.some((w) => {
    const left = nearestOnLine(a, w.a, w.b).along;
    const right = nearestOnLine(b, w.a, w.b).along;
    const u = unit(w.a, w.b);
    return Math.abs(left - right) > EPS && [left, right].every((t) =>
      nearestOnLine(step(w.a, u, t, 0), a, b).gap < EPS);
  }));
}

// Only the part of a floor supported all the way to ground can carry the next.
// Once a valid outline is reached again, floors above can reuse their checks.
export function checkSupport(house, previous = []) {
  const levels = [];
  for (const [floor, { walls, wallThickness, columns, balconies }] of house.floors.entries()) {
    const lower = levels[floor - 1];
    const below = lower?.coverage;
    const stairs = house.stairs.filter((s) => s.floor === floor);
    const old = previous[floor];
    if (old && old.walls === walls && old.wallThickness === wallThickness && old.below === below && old.foundation === lower?.base &&
        old.columns === columns && old.balconies === balconies && (!columns?.length || old.postsBelow === lower?.validColumns) &&
        old.stairs.length === stairs.length && stairs.every((s, i) => s === old.stairs[i])) {
      levels.push(old);
      continue;
    }
    const shape = footprint(walls);
    const { lines, areas } = floor ? unsupported(below, walls.map(({ a, b }) => [a, b]), shape) : { lines: [], areas: [] };
    const unsupportedParts = floor ? stairs.flatMap((s) =>
      difference([polygon(stairFootprint(s))], below).map((area) => ({ id: s.id, area, kind: 'stairs' }))) : [];
    const foundation = lower?.base;
    // A separate island entirely on projected coverage has no connection
    // to a slab below. Sharing an edge joins polygons, a point does not.
    if (below !== foundation) for (const poly of shape) {
      if (clipping.union(foundation, poly).length > foundation.length) areas.push(poly);
    }
    const base = areas.length ? difference(shape, areas) : shape;
    const validColumns = [];
    for (const item of columns ?? []) {
      const foot = polygon(accessoryCorners('column', item));
      const stacked = lower?.validColumns.some((post) => distance(post, item) <= EPS);
      const gaps = floor && !stacked ? difference([foot], base) : [];
      if (gaps.length) unsupportedParts.push(...gaps.map((area) => ({ id: item.id, area, kind: 'column' })));
      else validColumns.push(item);
    }
    for (const item of balconies ?? []) {
      const deck = polygon(accessoryCorners('balcony', item));
      for (const area of difference([deck], below ?? [])) unsupportedParts.push({ id: item.id, area, kind: 'balcony' });
    }
    const coverage = areas.length ? base : projected(base, walls, validColumns, balconies ?? []);
    const invalid = Boolean(lines.length || areas.length || unsupportedParts.length);
    levels.push({ floor, walls, wallThickness, below, foundation, stairs, columns, balconies,
      shape, base, coverage, validColumns, postsBelow: lower?.validColumns, lines, areas, unsupportedParts, invalid });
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
    return level.unsupportedParts.some(({ id, area }) =>
      difference([area], old.unsupportedParts.filter((s) => s.id === id).map((s) => s.area)).length);
  });
}
