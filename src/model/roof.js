import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { accessoryCorners, SIZES, elevations, step, unit } from '../house.js';
import { findOutlines } from '../rooms.js';
import { outlined, white } from './ink.js';
import { combine, cutHoles, edgesOf, fromRings, planLines, raise, strip, toRings } from './shapes.js';
import { joinWalls, outerArea } from './wall-plan.js';

// Measured straight up, on flat and sloped roofs alike.
const ROOF = 0.5;
const RISE = 0.5;
const OVERHANG = 1;
// How far a corner may be from a true rectangle, and how alike the sides of a square are.
const TOLERANCE = 0.05;

// The highest floor with a closed outline, or -1.
const roofLevel = (house) => house.floors.findLastIndex(({ walls }) => findOutlines(walls).length > 0);

// The rectangle these corners make, or null. `way` runs along the longer side, or along the
// side nearest to x on a square. `long` and `wide` reach from the middle to the corners.
function rectangleOf(corners) {
  if (corners.length !== 4) return null;
  const [a, b, c, d] = corners;
  const middle = { x: (a.x + b.x + c.x + d.x) / 4, z: (a.z + b.z + c.z + d.z) / 4 };
  // Each side is averaged with the one across from it.
  const sides = [[a, b, c, d], [b, c, d, a]].map(([p, q, r, s]) => {
    const side = { x: (q.x - p.x + r.x - s.x) / 4, z: (q.z - p.z + r.z - s.z) / 4 };
    return { way: unit({ x: 0, z: 0 }, side), half: Math.hypot(side.x, side.z) };
  });
  const [first, second] = sides;
  const isTrue = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([ahead, aside], i) => {
    const { x, z } = step(middle, first.way, ahead * first.half, aside * second.half);
    return Math.hypot(corners[i].x - x, corners[i].z - z) <= TOLERANCE;
  });
  if (!isTrue) return null;

  const isSquare = 2 * Math.abs(first.half - second.half) <= TOLERANCE;
  sides.sort((p, q) => (isSquare ? Math.abs(q.way.x) - Math.abs(p.way.x) : q.half - p.half));
  const wide = sides[1].half;
  return { middle, way: sides[0].way, long: isSquare ? wide : sides[0].half, wide };
}

export function roofProblem(house, style) {
  if (style === 'none') return null;
  const level = roofLevel(house);
  if (level < 0) return 'open';
  if (style === 'flat') return null;
  return findOutlines(house.floors[level].walls).every(rectangleOf) ? null : 'shape';
}

// The roof to show. The saved choice stays as it is, so a slope returns once the shape allows it.
export function effectiveRoof(house) {
  const problem = roofProblem(house, house.roof);
  if (problem === 'open') return 'none';
  return problem === 'shape' ? 'flat' : house.roof;
}

// Triangles covering some flat shapes whose corners bulge outwards.
function fillShapes(shapes) {
  const points = shapes.flatMap(([first, ...rest]) =>
    rest.slice(1).flatMap((corner, i) => [first, rest[i], corner].flat()));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Separating axes for two rotated rectangles. On each axis their projected
// radii grow linearly with the eave length. Keep at least one separating gap.
function clearance(a, b, THICK) {
  const across = ({ x, z }) => ({ x: -z, z: x });
  const projection = (v, axis) => Math.abs(v.x * axis.x + v.z * axis.z);
  const delta = { x: a.middle.x - b.middle.x, z: a.middle.z - b.middle.z };
  return Math.max(...[a.way, across(a.way), b.way, across(b.way)].map((axis) => {
    let gap = projection(delta, axis);
    let growth = 0;
    for (const { way, long, wide } of [a, b]) {
      const x = projection(way, axis);
      const z = projection(across(way), axis);
      gap -= x * (long + THICK / 2) + z * (wide + THICK / 2);
      growth += x + z;
    }
    return (gap - 0.001) / growth;
  }));
}

// A gable or hip roof whose underside meets the outer top edges of the walls.
function addSlopes(group, { middle, way, long, wide }, style, base, overhang, THICK) {
  const isGable = style === 'gable';
  const [wallEnd, wallSide] = [long + THICK / 2, wide + THICK / 2];
  const [end, side] = [wallEnd + overhang, wallSide + overhang];
  const ridge = isGable ? end : long - wide;
  const eaves = base - overhang * RISE + ROOF;
  const peak = base + wallSide * RISE + ROOF;
  const at = (ahead, height, aside) => {
    const { x, z } = step(middle, way, ahead, aside);
    return [x, height, z];
  };

  // The corners of the eaves in order, and the ends of the ridge.
  const [a, b, c, d] = [at(-end, eaves, -side), at(end, eaves, -side), at(end, eaves, side), at(-end, eaves, side)];
  const [p, q] = [at(-ridge, peak, 0), at(ridge, peak, 0)];
  // On a square the hip roof's ridge is a single point.
  const slopes = ridge === 0 ? [[a, p, b], [c, p, d]] : [[a, p, q, b], [c, q, p, d]];
  if (!isGable) slopes.push([b, q, c], [d, p, a]);
  const rim = isGable ? [a, b, q, c, d, p] : [a, b, c, d];

  const under = ([x, height, z]) => [x, height - ROOF, z];
  outlined(group, fillShapes([
    ...slopes,
    ...slopes.map((slope) => slope.map(under).reverse()),
    ...rim.map((corner, i) => [corner, rim[(i + 1) % rim.length]]).map(([from, to]) => [from, to, under(to), under(from)]),
  ]));

  // The walls below and the roof above already draw the edges of the gable ends.
  if (!isGable) return;
  const gableEnd = (ahead) => [at(ahead, base, -wallSide), at(ahead, peak - ROOF, 0), at(ahead, base, wallSide)];
  group.add(new Mesh(fillShapes([gableEnd(wallEnd), gableEnd(-wallEnd).reverse()]), white));
}

// Takes out the parts of an area that are narrower than a wall.
function withoutSlivers(area, THICK) {
  // A little less than half a wall, so parts exactly as wide as a wall stay.
  const half = THICK / 2 - 0.001;
  const alongEdges = (polygons) => edgesOf(polygons).map(([a, b]) =>
    strip({ a, b }, -half, Math.hypot(b.x - a.x, b.z - a.z) + half, half));
  const reach = ([outside]) => {
    const [xs, zs] = [0, 1].map((axis) => outside.map((point) => point[axis]));
    return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  };
  return area.flatMap((polygon) => {
    try {
      // Narrow parts vanish when the edges are taken off, and don't come back with them.
      const core = combine('difference', [polygon], ...alongEdges([polygon]));
      if (core.length === 0) return [];
      const kept = combine('union', core, ...alongEdges(core));
      // The short tips of sharp corners stay.
      const slivers = combine('difference', [polygon], kept).filter((part) => reach(part) > 2 * THICK);
      return cutHoles([polygon], slivers);
    } catch {
      return [polygon];
    }
  });
}

// `drawn` and `posts` are lines the house already has where this roof starts; see planLines.
function addFlat(group, area, base, drawn, posts) {
  if (area.length === 0) return;
  group.add(new Mesh(raise(fromRings(area), base, base + ROOF), white));
  group.add(planLines(area, base + ROOF, base, { drawn, posts }));
}

const wallEdges = ({ walls, wallThickness }) => edgesOf(joinWalls({ walls, wallThickness, openings: [] }).whole);

export function buildRoof(house) {
  const style = effectiveRoof(house);
  if (style === 'none') return null;
  const group = new Group();
  group.name = 'Roof';

  const level = roofLevel(house);
  const floor = house.floors[level];
  const levels = elevations(house);
  const base = levels[level + 1] - SIZES.slab;
  const thickness = floor.wallThickness ?? SIZES.wallThickness;
  let covered = outerArea(floor.walls, thickness);
  if (style === 'flat') addFlat(group, covered, base, wallEdges(floor));
  else {
    const roofs = findOutlines(floor.walls).map(rectangleOf);
    for (const roof of roofs) {
      let overhang = OVERHANG;
      for (const other of roofs) {
        if (other !== roof) overhang = Math.min(overhang, clearance(roof, other, thickness));
      }
      addSlopes(group, roof, style, base, Math.max(0, overhang), thickness);
    }
  }

  for (const piece of group.children) piece.userData.level = level;

  // Each slab covers only the ceiling immediately below it.
  for (let i = level - 1; i >= 0; i--) {
    const below = house.floors[i];
    const upper = edgesOf(covered);
    const area = outerArea(below.walls, below.wallThickness);
    const decks = (house.floors[i + 1].balconies ?? []).map((item) => toRings(accessoryCorners('balcony', item)));
    const low = withoutSlivers(cutHoles(area, [...covered, ...decks]), below.wallThickness ?? SIZES.wallThickness);
    const start = group.children.length;
    if (low.length) addFlat(group, low, levels[i + 1] - SIZES.slab, [...wallEdges(below), ...upper], upper.map(([corner]) => corner));
    for (const piece of group.children.slice(start)) piece.userData.level = i;
    covered = area;
  }
  return group;
}
