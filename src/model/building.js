import {
  BoxGeometry, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, LineSegments, Matrix4, Mesh, Path,
  PlaneGeometry, Shape, ShapeUtils, Vector2, Vector3,
} from 'three';
import polygonClipping from 'polygon-clipping';
import { SIZES, pointOnWall, wallLength } from '../house.js';
import { findOutlines } from '../rooms.js';
import { isStraight, nearestOnLine } from '../walls.js';
import { glass, ink, isShared, outlined, surface, white } from './ink.js';

// Turns house data into shapes. Plan x is world x, plan z is world z and height is y.
// Outlines are handled as polygon-clipping data: a polygon is a list of rings (the
// outside, then any holes), and a ring is a list of [x, z] pairs.

const { wallHeight: WALL, slab: SLAB, stairs: STAIRS } = SIZES;
const HALF = SIZES.wallThickness / 2;
const GROUND = 0.5;
const UPPER = WALL + SLAB;
const STEPS = 16;

// Corners reaching further than this many half thicknesses are cut off square.
const LONGEST_POINT = 4;
// Openings are cut this much wider than the wall, so no sliver is left on its faces.
const CUT = 0.001;
// Steps and gaps up to this many feet are leftovers from joining, not part of the plan.
const HAIRLINE = 0.0001;
// How far filled plans may differ from their true area, in square feet.
const AREA_SLACK = 0.01;
// Bends smaller than this (about one degree) get no upright line.
const BEND = 0.02;

// Door and window parts. Nothing reaches further than 0.15 ft from the wall.
const FRAME = { width: 0.2, depth: 0.6 };
const BAR = { width: 0.12, depth: 0.2 };
const LEAF = 0.15;
const HANDLE = { size: 0.15, depth: 0.7, height: 3, inset: 0.3 };
const HINGE = { width: 0.12, height: 0.4, depth: 0.1, heights: [1, 5.8] };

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
function combine(operation, ...areas) {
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

const unit = (from, to) => {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  return { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
};
// The point `ahead` along a direction from `p`, and `aside` a quarter turn clockwise from it.
const step = (p, direction, ahead, aside) => ({
  x: p.x + direction.x * ahead - direction.z * aside,
  z: p.z + direction.z * ahead + direction.x * aside,
});

// The part of a wall between two distances from its start, as a rectangle.
function strip(wall, from, to, half = HALF) {
  const along = unit(wall.a, wall.b);
  return toRings([[from, -half], [to, -half], [to, half], [from, half]].map(([ahead, aside]) => step(wall.a, along, ahead, aside)));
}

// Every wall end, grouped by junction, in clockwise order round it.
function findJunctions(walls) {
  const junctions = new Map();
  for (const wall of walls) {
    for (const [point, far] of [[wall.a, wall.b], [wall.b, wall.a]]) {
      const key = `${point.x},${point.z}`;
      if (!junctions.has(key)) junctions.set(key, []);
      const way = unit(point, far);
      junctions.get(key).push({ wall, point, way, angle: Math.atan2(way.z, way.x), length: wallLength(wall) });
    }
  }
  for (const ends of junctions.values()) ends.sort((p, q) => p.angle - q.angle);
  return [...junctions.values()];
}

// Shapes the corner between a wall end and the next one clockwise. `right` and `left` run
// from the wall's face to a point both walls share, so neighbouring walls fit together
// exactly. At a right angle this is the same as running both walls on by half a thickness.
// At other angles that would leave a notch or a stub, so the faces are run on until they meet.
function shapeCorner(end, next) {
  const { point } = end;
  const face = step({ x: 0, z: 0 }, end.way, 0, 1);
  const nextFace = step({ x: 0, z: 0 }, next.way, 0, -1);
  const spread = 1 + face.x * nextFace.x + face.z * nextFace.z;
  const turn = next.angle - end.angle;
  const isOutside = (turn > 0 ? turn : turn + 2 * Math.PI) >= Math.PI;

  // The faces meet HALF * sqrt(2 / spread) from the junction, and `ahead` along the walls.
  const ahead = (HALF * (nextFace.x * end.way.x + nextFace.z * end.way.z)) / spread;
  const canMeet = isOutside ? spread * LONGEST_POINT ** 2 >= 2 : ahead <= Math.min(end.length, next.length) / 2;
  if (canMeet) {
    const tip = { x: point.x + ((face.x + nextFace.x) * HALF) / spread, z: point.z + ((face.z + nextFace.z) * HALF) / spread };
    end.right = [tip];
    next.left = [tip];
  } else if (isOutside) {
    const [p, q] = [step(point, end.way, -HALF, HALF), step(point, next.way, -HALF, -HALF)];
    const middle = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
    end.right = [p, middle];
    next.left = [q, middle];
  } else {
    // Short walls at a narrow angle overlap instead.
    end.right = [step(point, end.way, 0, HALF)];
    next.left = [step(point, next.way, 0, -HALF)];
  }
}

// One polygon for each wall, fitted to its neighbours. Loose ends run on by half a thickness.
// Where walls that form the outline meet, they are fitted to each other alone and any other
// wall just starts at the junction, so the outside matches the slab and the other floor.
function wallPieces(walls, isAround = () => true) {
  const endsOf = new Map(walls.map((wall) => [wall, []]));
  for (const ends of findJunctions(walls)) {
    const around = ends.filter((end) => isAround(end.wall));
    const fitted = around.length > 1 ? around : ends;
    const ahead = ends.length === 1 ? -HALF : 0;
    for (const end of ends) {
      end.right = [step(end.point, end.way, ahead, HALF)];
      end.left = [step(end.point, end.way, ahead, -HALF)];
    }
    if (fitted.length > 1) fitted.forEach((end, i) => shapeCorner(end, fitted[(i + 1) % fitted.length]));
    for (const end of ends) {
      const middle = ends.length === 1 ? [] : [end.point];
      endsOf.get(end.wall).push([...end.right, ...middle, ...end.left.toReversed()]);
    }
  }
  return walls.map((wall) => toRings(endsOf.get(wall).flat()));
}

// The walls that form a floor's closed outlines, without dividers and loose walls.
const outlineWalls = (walls) =>
  findOutlines(walls).flatMap((points) => points.map((a, i) => ({ a, b: points[(i + 1) % points.length] })));

// The area a floor's slab covers, out to the outer wall faces, as polygon-clipping data.
export function outerArea(walls) {
  const around = outlineWalls(walls);
  if (around.length === 0) return [];
  try {
    return combine('union', ...wallPieces(around)).map(([outside]) => [outside]);
  } catch {
    return findOutlines(walls).map(toRings);
  }
}

const reach = (opening) => {
  const half = SIZES[opening.type].width / 2;
  return [opening.offset - half, opening.offset + half];
};

// A wall's rectangle, run on past both ends, in the parts its openings leave.
function splitWall(wall, openings) {
  const cuts = openings.filter((o) => o.wallId === wall.id).map(reach).sort(([p], [q]) => p - q);
  const starts = [-HALF, ...cuts.map(([, to]) => to)];
  const stops = [...cuts.map(([from]) => from), wallLength(wall) + HALF];
  return starts.map((start, i) => strip(wall, start, stops[i]));
}

// The plan of a floor's walls: `whole` for its lines, and `cut` with the openings taken out.
function joinWalls({ walls, openings }) {
  try {
    const around = outlineWalls(walls);
    const isAround = (wall) => {
      const middle = pointOnWall(wall, wallLength(wall) / 2);
      return around.some(({ a, b }) => isStraight(middle, a, b));
    };
    const whole = combine('union', ...wallPieces(walls, isAround));
    if (openings.length === 0) return { whole, cut: whole };
    const gaps = openings.map((o) => strip(walls.find((w) => w.id === o.wallId), ...reach(o), HALF + CUT));
    return { whole, cut: combine('difference', whole, ...gaps) };
  } catch {
    // The joining library can fail on awkward input. Separate walls still make a house.
    return {
      whole: walls.map((wall) => strip(wall, -HALF, wallLength(wall) + HALF)),
      cut: walls.flatMap((wall) => splitWall(wall, openings)),
    };
  }
}

// Lines round the bottom and top of a raised plan, and up each corner. `hasTop` can leave
// out the top line between two corners.
function planLines(multiPolygon, from, to, hasTop = () => true) {
  const points = [];
  for (const corners of multiPolygon.flat().map(cornersOf)) {
    if (corners.length < 3) continue;
    corners.forEach((corner, i) => {
      const { x, z } = corner;
      const next = corners[(i + 1) % corners.length];
      points.push(x, from, z, next.x, from, next.z);
      if (hasTop(corner, next)) points.push(x, to, z, next.x, to, next.z);
      const p = unit(corners.at(i - 1), corner);
      const q = unit(corner, next);
      if (Math.abs(p.x * q.z - p.z * q.x) > BEND || p.x * q.x + p.z * q.z < 0) points.push(x, from, z, x, to, z);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return new LineSegments(geometry, ink);
}

function cutHoles(area, holes) {
  if (area.length === 0 || holes.length === 0) return area;
  try {
    return combine('difference', area, ...holes);
  } catch {
    return area;
  }
}

function addSlab(group, area, holes, from, to) {
  const slab = cutHoles(area, holes);
  if (slab.length === 0) return;
  group.add(new Mesh(raise(fromRings(slab), from, to), white));
  // The walls standing on the edge already draw the line there.
  const edges = area.flat().map(cornersOf).flatMap((corners) => corners.map((a, i) => [a, corners[(i + 1) % corners.length]]));
  const isInside = (a, b) => {
    const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    return edges.every(([start, end]) => nearestOnLine(middle, start, end).gap > HAIRLINE);
  };
  group.add(planLines(slab, from, to, isInside));
}

const rectangle = (left, bottom, right, top) =>
  [[left, bottom], [right, bottom], [right, top], [left, top]].map(([x, y]) => new Vector2(x, y));

// A flat shape given thickness, centred on the middle of the wall.
const thicken = (shape, depth) => new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);

// Doors and windows are built along x with their middle at 0, standing on the floor.
// A door's hinges are on its -x side, the end nearer the wall's start, and show on the
// +z face, the side it opens towards. Flipping turns the whole door half round.
function buildDoor() {
  const door = new Group();
  const side = SIZES.door.width / 2;
  const { height } = SIZES.door;
  const inside = side - FRAME.width;
  const frame = new Shape([
    [-side, 0], [-inside, 0], [-inside, height - FRAME.width], [inside, height - FRAME.width], [inside, 0],
    [side, 0], [side, height], [-side, height],
  ].map(([x, y]) => new Vector2(x, y)));
  outlined(door, thicken(frame, FRAME.depth));

  const leafHeight = height - FRAME.width;
  outlined(door, new BoxGeometry(2 * inside, leafHeight, LEAF), [0, leafHeight / 2, 0]);
  outlined(door, new BoxGeometry(HANDLE.size, HANDLE.size, HANDLE.depth), [inside - HANDLE.inset, HANDLE.height, 0]).name = 'Handle';
  for (const y of HINGE.heights) {
    const hinge = new BoxGeometry(HINGE.width, HINGE.height, HINGE.depth);
    outlined(door, hinge, [-inside + HINGE.width / 2, y, (LEAF + HINGE.depth) / 2]).name = 'Hinge';
  }
  return door;
}

function buildWindow() {
  const window = new Group();
  const { width, height, sill } = SIZES.window;
  const [x, y] = [width / 2, height / 2];
  const [insideX, insideY] = [x - FRAME.width, y - FRAME.width];
  const bar = BAR.width / 2;
  const middle = [0, sill + y, 0];

  const frame = new Shape(rectangle(-x, -y, x, y));
  frame.holes = [new Path(rectangle(-insideX, -insideY, insideX, insideY))];
  outlined(window, thicken(frame, FRAME.depth), middle);

  // One cross, so no lines show where the bars meet.
  const cross = new Shape([
    [-bar, -insideY], [bar, -insideY], [bar, -bar], [insideX, -bar], [insideX, bar], [bar, bar],
    [bar, insideY], [-bar, insideY], [-bar, bar], [-insideX, bar], [-insideX, -bar], [-bar, -bar],
  ].map(([px, py]) => new Vector2(px, py)));
  outlined(window, thicken(cross, BAR.depth), middle);
  outlined(window, new PlaneGeometry(2 * insideX, 2 * insideY), middle, glass);
  return window;
}

function addOpeningParts(group, wall, opening, base, { wallTop, fillers }) {
  const { x, z } = pointOnWall(wall, opening.offset);
  const along = unit(wall.a, wall.b);
  const turn = Math.atan2(-along.z, along.x);
  const place = (object, y, extraTurn = 0) => {
    object.position.set(x, y, z);
    object.rotation.y = turn + extraTurn;
    group.add(object);
  };

  const isDoor = opening.type === 'door';
  const part = isDoor ? buildDoor() : buildWindow();
  part.name = isDoor ? 'Door' : 'Window';
  place(part, base, opening.flip ? Math.PI : 0);

  const { width, height, sill } = SIZES[opening.type];
  // Fillers have no lines, so they read as part of the wall around them.
  const fill = (from, to) => {
    const geometry = new BoxGeometry(width, to - from, SIZES.wallThickness);
    // A box's third side is its top.
    const material = to === WALL ? [white, white, wallTop, white, white, white] : white;
    const filler = new Mesh(geometry, material);
    place(filler, base + (from + to) / 2);
    fillers.push(filler);
  };
  fill(sill + height, WALL);
  if (sill > 0) fill(0, sill);
}

function buildFloor(data, level, stairs, shared) {
  const group = new Group();
  group.name = `Floor ${level + 1}`;
  if (data.walls.length === 0) return group;

  const base = level * UPPER;
  const holes = level === 0 ? [] : stairs.map((s) => toRings(stairFootprint(s)));
  addSlab(group, outerArea(data.walls), holes, base - (level === 0 ? GROUND : SLAB), base);

  const { whole, cut } = joinWalls(data);
  group.add(new Mesh(raise(fromRings(cut), base, base + WALL), [shared.wallTop, white]));
  group.add(planLines(whole, base, base + WALL));
  for (const opening of data.openings) {
    addOpeningParts(group, data.walls.find((w) => w.id === opening.wallId), opening, base, shared);
  }
  return group;
}

// The uphill direction on the plan for each quarter turn.
const UPHILL = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }];

// The corners of a flight on the plan, clockwise from the bottom step's left.
export function stairFootprint(stairs) {
  const [long, wide] = [STAIRS.length / 2, STAIRS.width / 2];
  return [[-long, -wide], [long, -wide], [long, wide], [-long, wide]].map(([ahead, aside]) =>
    step(stairs, UPHILL[stairs.turn], ahead, aside));
}

// One solid flight: its side view, drawn uphill, given the width of the stairs.
function stairGeometry(stairs) {
  const points = [new Vector2(0, 0)];
  for (let i = 0; i < STEPS; i += 1) {
    const height = ((i + 1) * UPPER) / STEPS;
    points.push(new Vector2((i * STAIRS.length) / STEPS, height), new Vector2(((i + 1) * STAIRS.length) / STEPS, height));
  }
  points.push(new Vector2(STAIRS.length, 0));

  const { x, z } = UPHILL[stairs.turn];
  const [start] = stairFootprint(stairs);
  const placed = new Matrix4()
    .makeBasis(new Vector3(x, 0, z), new Vector3(0, 1, 0), new Vector3(-z, 0, x))
    .setPosition(start.x, 0, start.z);
  return new ExtrudeGeometry(new Shape(points), { depth: STAIRS.width, bevelEnabled: false }).applyMatrix4(placed);
}

// `show` is '1', '2' or 'both'. The view recolours userData.wallTop and hides userData.fillers.
export function buildHouse(house, { show = 'both' } = {}) {
  const model = new Group();
  model.userData = { wallTop: surface(0xffffff), fillers: [] };
  house.floors.forEach((data, level) => {
    if (show === 'both' || show === `${level + 1}`) model.add(buildFloor(data, level, house.stairs, model.userData));
  });
  if (show !== '2') {
    const flights = new Group();
    flights.name = 'Stairs';
    for (const stairs of house.stairs) outlined(flights, stairGeometry(stairs));
    model.add(flights);
  }
  return model;
}

export function disposeModel(group) {
  const materials = new Set([group.userData.wallTop]);
  group.traverse((object) => {
    object.geometry?.dispose();
    for (const material of [object.material].flat()) materials.add(material);
  });
  for (const material of materials) if (material && !isShared(material)) material.dispose();
}
