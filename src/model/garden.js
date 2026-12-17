import {
  BoxGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, Matrix4, Mesh, Shape, Vector2, Vector3,
} from 'three';
import { wallHeights } from '../heights.js';
import { elevations, stairFootprint, step, unit } from '../house.js';
import {
  RAIL_HEIGHT, RAIL_WALL, TREAD, canopiesOf, createIndoors, createTerrain, fromFace, partsOf, railingRun, raisedBy, stepRails, stepsOf,
} from '../outside.js';
import { bark, grass, leaf, leafLine, path, white } from './ink.js';
import { buildRailing, inked, joined } from './railing.js';
import { combine, fromRings, planLines, raise, toRings } from './shapes.js';

// Everything outside the house in 3D. Each child of the group belongs to one part, which its
// `userData.outside` names, and to a level, like the pieces of the roof.

// How far the grass goes beyond the house and what stands round it.
const LAWN = 24;
const PATH = 0.08;
const INK = 0.07;

// Puts a shape in front of a wall: x along the wall, y up and z away from it. On one side of
// a wall that is a mirror image, so its faces are turned round again.
function placed(geometry, { face, along, out }, y) {
  const isMirrored = along.x * out.z - along.z * out.x < 0;
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.applyMatrix4(new Matrix4()
    .makeBasis(new Vector3(along.x, 0, along.z), new Vector3(0, 1, 0), new Vector3(out.x, 0, out.z)).setPosition(face.x, y, face.z));
  if (!isMirrored) return flat;
  const { array } = flat.attributes.position;
  for (let i = 0; i < array.length; i += 9) {
    for (let n = 0; n < 3; n += 1) [array[i + n], array[i + 6 + n]] = [array[i + 6 + n], array[i + n]];
  }
  flat.computeVertexNormals();
  return flat;
}

function stepsGeometry({ frame, width, landing, drop, risers }) {
  const points = [new Vector2(0, -drop), new Vector2(0, 0), new Vector2(landing, 0)];
  for (let i = 1; i < risers; i += 1) {
    const y = (-drop * i) / risers;
    points.push(new Vector2(landing + (i - 1) * TREAD, y), new Vector2(landing + i * TREAD, y));
  }
  points.push(new Vector2(landing + (risers - 1) * TREAD, -drop));
  // Drawn from the side, and then turned so that its x becomes the way out.
  const side = new ExtrudeGeometry(new Shape(points), { depth: width, bevelEnabled: false });
  side.applyMatrix4(new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(0, 1, 0), new Vector3(-1, 0, 0)).setPosition(width / 2, 0, 0));
  return placed(side, frame, 0);
}

function canopyGeometry({ frame, width, depth, style }, y) {
  const half = width / 2;
  const points = [new Vector2(-half, 0), new Vector2(half, 0), new Vector2(half, 0.35)];
  if (style === 'gable') points.push(new Vector2(0, 0.35 + half * 0.5));
  points.push(new Vector2(-half, 0.35));
  return placed(new ExtrudeGeometry(new Shape(points), { depth, bevelEnabled: false }), frame, y);
}

// Plants are soft shapes, so instead of lines on their edges they get an ink outline: the same
// shape, a little larger and seen from the inside. `pieces` make a shape that much larger.
function plant(name, pieces) {
  const group = new Group();
  group.name = name;
  const add = (material, role, makers) => {
    const mesh = new Mesh(joined(makers.map((make) => make(0))), material);
    mesh.userData.role = role;
    const outline = new Mesh(joined(makers.map((make) => make(INK))), leafLine);
    outline.userData.isOutline = true;
    group.add(mesh, outline);
  };
  add(leaf, 'leaf', pieces);
  return { group, add };
}

// Numbers that look random but are the same each time for the same part.
function chance(id) {
  let seed = [...id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;
  const next = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  // The first ones hardly differ between similar names.
  for (let i = 0; i < 4; i += 1) next();
  return next;
}
const blob = (x, y, z, radius) => (extra) => new IcosahedronGeometry(radius + extra, 3).translate(x, y, z);

function buildTree({ id, x, z, size, style }, y) {
  const next = chance(id);
  const trunk = size * 0.022 + 0.12;
  const bare = size * (style === 'pine' ? 0.14 : 0.3);
  let pieces;
  if (style === 'pine') {
    pieces = [0, 1, 2].map((i) => {
      const [low, tall, radius] = [bare + size * 0.22 * i, size * 0.42, size * (0.23 - i * 0.055)];
      return (extra) => new ConeGeometry(radius + extra, tall + extra * 2, 20).translate(x, y + low + tall / 2, z);
    });
  } else {
    const radius = size * 0.24;
    const turn = next() * Math.PI * 2;
    const around = [0, 1, 2, 3].map((i) => {
      const angle = turn + (i * Math.PI) / 2;
      const r = radius * (0.72 + next() * 0.2);
      return blob(x + Math.cos(angle) * radius * 0.72, y + bare + r * (0.95 + next() * 0.35), z + Math.sin(angle) * radius * 0.72, r);
    });
    pieces = [...around, blob(x, y + size - radius, z, radius)];
  }
  const { group, add } = plant('Tree', pieces);
  const height = bare + size * 0.15;
  add(bark, 'bark', [(extra) => new CylinderGeometry(trunk * 0.75 + extra, trunk + extra, height, 10).translate(x, y + height / 2, z)]);
  return group;
}

function buildBush({ id, x, z, size }, y) {
  const next = chance(id);
  const radius = size / 2;
  const turn = next() * Math.PI * 2;
  const sides = [0, 1, 2].map((i) => {
    const angle = turn + (i * Math.PI * 2) / 3;
    const r = radius * (0.6 + next() * 0.15);
    return blob(x + Math.cos(angle) * radius * 0.6, y + r * 0.75, z + Math.sin(angle) * radius * 0.6, r);
  });
  return plant('Bush', [...sides, blob(x, y + size - radius * 0.85, z, radius * 0.85)]).group;
}

// The corners of a path on the plan.
export function pathCorners({ a, b, width }) {
  const ahead = unit(a, b);
  return [step(a, ahead, 0, -width / 2), step(b, ahead, 0, -width / 2), step(b, ahead, 0, width / 2), step(a, ahead, 0, width / 2)];
}

// Paths join into one surface. Where two ends meet, the corner between them is filled.
function pathArea(paths) {
  const areas = paths.map((item) => toRings(pathCorners(item)));
  const ends = paths.flatMap(({ a, b, width }, i) => [a, b].map((p) => ({ p, half: width / 2, i })));
  for (const { p: { x, z }, half, i } of ends) {
    if (!ends.some((other) => other.i !== i && Math.hypot(other.p.x - x, other.p.z - z) < 0.3)) continue;
    areas.push(toRings([{ x: x - half, z: z - half }, { x: x + half, z: z - half }, { x: x + half, z: z + half }, { x: x - half, z: z + half }]));
  }
  try {
    return combine('union', ...areas);
  } catch {
    return areas;
  }
}

function lawnAround(house, flights) {
  const points = [
    ...house.floors.flatMap(({ walls }) => walls.flatMap(({ a, b }) => [a, b])),
    ...partsOf(house).flatMap((part) => (part.a ? [part.a, part.b] : [part])),
    ...flights.flatMap((flight) => [-1, 1].map((side) => fromFace(flight.frame, (side * flight.width) / 2, flight.reach))),
  ];
  if (!points.length) points.push({ x: 0, z: 0 });
  // It grows in larger steps, so that it rarely changes while something is moved.
  const edge = (axis, way) => way * Math.ceil((points.reduce((most, p) => Math.max(most, way * p[axis]), -Infinity) + LAWN) / 4) * 4;
  const [left, right, far, near] = [edge('x', -1), edge('x', 1), edge('z', -1), edge('z', 1)];
  return toRings([{ x: left, z: far }, { x: right, z: far }, { x: right, z: near }, { x: left, z: near }]);
}

// A flat area with a thickness, and lines round it.
function slab(area, from, to, material, name, role) {
  const mesh = new Mesh(raise(fromRings(area), from, to), material);
  mesh.name = name;
  mesh.userData.role = role;
  mesh.add(planLines(area, from, to));
  return mesh;
}

// Null when there is nothing outside.
export function buildOutside(house) {
  const group = new Group();
  group.name = 'Outside';
  const levels = elevations(house);
  const drop = raisedBy(house);
  const flights = stepsOf(house);
  const add = (pieces, outside, { level = 0, wallId } = {}) => {
    for (const piece of pieces) {
      Object.assign(piece.userData, { level, outside, hostId: wallId });
      group.add(piece);
    }
  };
  if (house.outside?.grass) add([slab([lawnAround(house, flights)], -drop - 0.3, -drop, grass, 'Grass', 'grass')], null);

  for (const flight of flights) {
    const rails = flight.rail ? buildRailing(stepRails(flight), flight.rail, RAIL_HEIGHT) : [];
    add([inked([stepsGeometry(flight)], white, 'Steps'), ...rails], { kind: 'steps', floor: 0, id: flight.id }, { wallId: flight.wallId });
  }

  const terrain = createTerrain(house);
  const isIndoors = createIndoors(house);
  for (const canopy of canopiesOf(house)) {
    const { floor, id, wallId, above, posts } = canopy;
    const y = levels[floor] + above;
    const roof = inked([canopyGeometry(canopy, y)], white, 'Porch roof');
    roof.userData.role = 'roof';
    const props = posts.map((p) => {
      const foot = terrain(p, true);
      return inked([new BoxGeometry(0.4, y - foot, 0.4).translate(p.x, (y + foot) / 2, p.z)], white, 'Post');
    });
    add([roof, ...props], { kind: 'canopy', floor, id }, { level: floor, wallId });
  }

  const heights = wallHeights(house);
  house.floors.forEach(({ walls }, floor) => {
    for (const wall of walls) {
      const height = heights[floor].get(wall.id);
      if (!wall.rail || height > RAIL_WALL) continue;
      const y = levels[floor] + height;
      const rail = buildRailing([[{ ...wall.a, y }, { ...wall.b, y }]], wall.rail, Math.max(1, 4 - height));
      add(rail, { kind: 'wallRail', floor, id: wall.id }, { level: floor, wallId: wall.id });
    }
  });

  for (const part of partsOf(house)) {
    const name = { kind: part.type, floor: 0, id: part.id };
    if (part.type === 'railing') add(buildRailing([railingRun(part, terrain, isIndoors)], part.style, RAIL_HEIGHT), name);
    if (part.type === 'tree') add([buildTree(part, -drop)], name);
    if (part.type === 'bush') add([buildBush(part, -drop)], name);
  }
  const paths = partsOf(house).filter(({ type }) => type === 'path');
  // One surface for all. Which path was tapped follows from the point.
  if (paths.length) add([slab(pathArea(paths), -drop - 0.1, -drop + PATH, path, 'Paths', 'path')], { kind: 'path', floor: 0, id: null });

  // A flight outdoors starts at the height of the floor, so it stands on a block.
  if (house.outside) {
    const outdoors = house.stairs.filter((flight) => flight.floor === 0 && !isIndoors(flight));
    add(outdoors.map((flight) => slab([toRings(stairFootprint(flight))], -drop, 0, white, 'Stair base', 'trim')), null);
  }
  return group.children.length ? group : null;
}

// Plan outlines of everything on the ground, as [from, to] pairs.
export function outsideLines(house) {
  const loop = (points) => points.map((point, i) => [point, points[(i + 1) % points.length]]);
  const circle = ({ x, z }, radius) => loop(Array.from({ length: 32 }, (_, i) =>
    ({ x: x + radius * Math.cos((i * Math.PI) / 16), z: z + radius * Math.sin((i * Math.PI) / 16) })));
  const steps = stepsOf(house).flatMap(({ frame, width, landing, reach, risers }) => {
    const across = (away) => [fromFace(frame, -width / 2, away), fromFace(frame, width / 2, away)];
    const [[a, b], [d, c]] = [across(0), across(reach)];
    return [...loop([a, b, c, d]), ...Array.from({ length: risers - 1 }, (_, i) => across(landing + i * TREAD))];
  });
  return [...steps, ...partsOf(house).flatMap((part) => {
    if (part.type === 'path') return loop(pathCorners(part));
    if (part.type === 'railing') return [[part.a, part.b]];
    return circle(part, part.type === 'tree' ? part.size * (part.style === 'pine' ? 0.23 : 0.4) : part.size / 2);
  })];
}
