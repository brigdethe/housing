import { BufferGeometry, Float32BufferAttribute, LineSegments, Path, Shape, ShapeUtils, Vector2 } from 'three';
import polygonClipping from 'polygon-clipping';
import { step, unit } from '../house.js';
import { nearestOnLine } from '../walls.js';
import { ink } from './ink.js';

// Plan areas and the solids made from them, shared by floors, walls, openings and roofs.
// Outlines are handled as polygon-clipping data: a polygon is a list of rings (the
// outside, then any holes), and a ring is a list of [x, z] pairs.

// Steps and gaps up to this many feet are leftovers from joining, not part of the plan.
const HAIRLINE = 0.0001;
// How far filled plans may differ from their true area, in square feet.
const AREA_SLACK = 0.01;
// Bends smaller than this (about one degree) get no upright line.
const BEND = 0.02;

// The polygon with these {x, z} points as its outside.
export const toRings = (points) => [points.map(({ x, z }) => [x, z])];

export function fromRings(multiPolygon) {
  const vectors = (corners) => corners.map(({ x, z }) => new Vector2(x, z));
  return multiPolygon.flatMap((polygon) => {
    const [outside, ...holes] = polygon.map(cornersOf);
    if (outside.length < 3) return [];
    const shape = new Shape(vectors(outside));
    shape.holes = holes.filter((hole) => hole.length > 2).map((hole) => new Path(vectors(hole)));
    return [shape];
  });
}

// The corners of a ring as {x, z} points. Joining repeats the first point at the end and
// can leave hairline steps and gaps where walls meet at odd angles. Those go, because
// they would draw stray lines and can break the shape builder.
function cornersOf(ring) {
  const corners = ring.map(([x, z]) => ({ x, z }));
  for (let i = 0; i < corners.length && corners.length > 2; ) {
    const before = corners.at(i - 1);
    const after = corners[(i + 1) % corners.length];
    if (nearestOnLine(corners[i], before, after).gap > HAIRLINE) {
      i += 1;
    } else {
      corners.splice(i, 1);
      i = Math.max(0, i - 1);
    }
  }
  return corners;
}

const rounded = (data) => (Array.isArray(data) ? data.map(rounded) : Math.round(data * 1e6) / 1e6);

// Joins or cuts plan areas. The library sometimes throws when points lie a hair apart;
// rounding them to a millionth of a foot usually gets past that. It can still throw.
export function combine(operation, ...areas) {
  try {
    return polygonClipping[operation](...areas);
  } catch {
    return polygonClipping[operation](...rounded(areas));
  }
}

const areaOf = (points) => Math.abs(ShapeUtils.area(points));
const halfwayRound = (ring) => [...ring.slice(ring.length >> 1), ...ring.slice(0, ring.length >> 1)];

// Triangles covering the inside of some rings. Three.js can quietly cover holes as well,
// depending on which corner the outside ring starts from, so the area is checked.
function fillRings(rings) {
  const [outside, ...holes] = rings;
  const area = areaOf(outside) - holes.reduce((sum, hole) => sum + areaOf(hole), 0);
  for (const start of [outside, halfwayRound(outside)]) {
    const corners = [start, ...holes].flat();
    const triangles = ShapeUtils.triangulateShape(start, holes).map((face) => face.map((i) => corners[i]));
    const filled = triangles.reduce((sum, triangle) => sum + areaOf(triangle), 0);
    if (Math.abs(filled - area) <= AREA_SLACK) return triangles;
  }
  return fillInBands(rings);
}

// A slower fill that can't cover a hole: cuts the plan into bands at every corner, then
// fills each band between one edge and the next.
function fillInBands(rings) {
  const edges = rings.flatMap((ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]]))
    .map(([p, q]) => (p.y < q.y ? [p, q] : [q, p]));
  const levels = [...new Set(rings.flat().map((p) => p.y))].sort((p, q) => p - q);
  const pointAt = ([p, q], y) => new Vector2(p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y), y);
  return levels.slice(1).flatMap((high, i) => {
    const low = levels[i];
    const sides = edges
      .filter(([p, q]) => p.y <= low && q.y >= high)
      .map((edge) => [pointAt(edge, low), pointAt(edge, high)])
      .sort(([p, q], [r, s]) => p.x + q.x - r.x - s.x);
    const triangles = [];
    for (let n = 0; n + 1 < sides.length; n += 2) {
      const [[a, b], [c, d]] = [sides[n], sides[n + 1]];
      triangles.push([a, c, d], [a, d, b]);
    }
    return triangles;
  });
}

// Stands plan shapes up between two heights. A shape's y is plan z, which is not mirrored.
// Material 0 is the top surface and 1 everything else. Every face points outwards.
export function raise(shapes, from, to) {
  const geometry = new BufferGeometry();
  const points = [];
  const add = (height, { x, y }) => points.push(x, height, y);
  const turned = (ring, clockwise) => (ShapeUtils.isClockWise(ring) === clockwise ? ring : ring.toReversed());
  const group = (start, materialIndex) => geometry.addGroup(start, points.length / 3 - start, materialIndex);

  for (const shape of shapes) {
    const { shape: outside, holes } = shape.extractPoints(12);
    const rings = [outside, ...holes];
    for (const ring of rings) if (ring[0].equals(ring.at(-1))) ring.pop();
    const triangles = fillRings(rings);

    const top = points.length / 3;
    for (const triangle of triangles) for (const p of turned(triangle, true)) add(to, p);
    group(top, 0);

    const rest = points.length / 3;
    for (const triangle of triangles) for (const p of turned(triangle, false)) add(from, p);
    rings.forEach((ring, n) => {
      turned(ring, n > 0).forEach((p, i, corners) => {
        const q = corners[(i + 1) % corners.length];
        add(from, p); add(to, p); add(from, q);
        add(to, p); add(to, q); add(from, q);
      });
    });
    group(rest, 1);
  }
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// The part of a wall or line between two distances from its start, as a rectangle.
export function strip({ a, b }, from, to, half) {
  const along = unit(a, b);
  return toRings([[from, -half], [to, -half], [to, half], [from, half]].map(([ahead, aside]) => step(a, along, ahead, aside)));
}

export function cutHoles(area, holes) {
  if (area.length === 0 || holes.length === 0) return area;
  try {
    return combine('difference', area, ...holes);
  } catch {
    return area;
  }
}

// Every side of some plan areas, as [a, b] points.
export const edgesOf = (multiPolygon) => multiPolygon.flat().map(cornersOf)
  .flatMap((corners) => corners.map((a, i) => [a, corners[(i + 1) % corners.length]]));

// The parts of the line from `a` to `b` that don't run along any of the edges.
function partsOff(a, b, edges) {
  const way = unit(a, b);
  const along = (p) => (p.x - a.x) * way.x + (p.z - a.z) * way.z;
  const isInLine = (p) => Math.abs((p.x - a.x) * way.z - (p.z - a.z) * way.x) <= HAIRLINE;
  let parts = [[0, along(b)]];
  for (const edge of edges) {
    if (!edge.every(isInLine)) continue;
    const [start, end] = edge.map(along).sort((p, q) => p - q);
    parts = parts.flatMap(([from, to]) => [[from, Math.min(to, start)], [Math.max(from, end), to]])
      .filter(([from, to]) => to - from > HAIRLINE);
  }
  return parts.map((ends) => ends.map((ahead) => step(a, way, ahead, 0)));
}

// Whether the outline turns enough at a corner to show an upright line there.
function isBent(before, corner, next) {
  const p = unit(before, corner);
  const q = unit(corner, next);
  return Math.abs(p.x * q.z - p.z * q.x) > BEND || p.x * q.x + p.z * q.z < 0;
}

// The lines of walls in bands of height, as flat coordinates: round the foot of the lowest
// band, up the corners of each, and round wherever walls end.
export function steppedLines(bands, base) {
  const points = [];
  const loops = (area) => area.flat().map(cornersOf).filter((corners) => corners.length > 2);
  bands.forEach(({ whole, top, from, to }, level) => {
    for (const corners of loops(whole)) {
      corners.forEach((corner, i) => {
        const { x, z } = corner;
        const next = corners[(i + 1) % corners.length];
        if (level === 0) points.push(x, base, z, next.x, base, next.z);
        if (isBent(corners.at(i - 1), corner, next)) points.push(x, base + from, z, x, base + to, z);
      });
    }
    for (const [a, b] of edgesOf(top)) points.push(a.x, base + to, a.z, b.x, base + to, b.z);
  });
  return points;
}

// Lines round a raised plan at both heights, and up each corner. `drawn` holds edges that
// already have a line at the `to` height, and `posts` the points that have an upright.
export function planLines(multiPolygon, from, to, { drawn = [], posts = [] } = {}) {
  const points = [];
  for (const corners of multiPolygon.flat().map(cornersOf)) {
    if (corners.length < 3) continue;
    corners.forEach((corner, i) => {
      const { x, z } = corner;
      const next = corners[(i + 1) % corners.length];
      points.push(x, from, z, next.x, from, next.z);
      for (const [a, b] of partsOff(corner, next, drawn)) points.push(a.x, to, a.z, b.x, to, b.z);
      if (posts.some((post) => Math.hypot(post.x - x, post.z - z) <= HAIRLINE)) return;
      if (isBent(corners.at(i - 1), corner, next)) points.push(x, from, z, x, to, z);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return new LineSegments(geometry, ink);
}
