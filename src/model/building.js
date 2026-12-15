import { ExtrudeGeometry, Group, Matrix4, Mesh, Shape, Vector2, Vector3 } from 'three';
import { SIZES, pointOnWall, wallLength } from '../house.js';
import { findOutlines } from '../rooms.js';
import { isStraight, nearestOnLine } from '../walls.js';
import { isShared, outlined, surface, white } from './ink.js';
import { addOpeningParts } from './openings.js';
import { HAIRLINE, combine, cornersOf, cutHoles, fromRings, planLines, raise, step, strip, toRings, unit } from './shapes.js';

export { fromRings, raise, toRings };

// Turns house data into shapes. Plan x is world x, plan z is world z and height is y.
// Plan areas are polygon-clipping data, as described in shapes.js.

const { wallHeight: WALL, slab: SLAB, stairs: STAIRS } = SIZES;
const HALF = SIZES.wallThickness / 2;
const GROUND = 0.5;
const UPPER = WALL + SLAB;
const STEPS = 16;

// Corners reaching further than this many half thicknesses are cut off square.
const LONGEST_POINT = 4;
// Openings are cut this much wider than the wall, so no sliver is left on its faces.
const CUT = 0.001;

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
  return starts.map((start, i) => strip(wall, start, stops[i], HALF));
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
      whole: walls.map((wall) => strip(wall, -HALF, wallLength(wall) + HALF, HALF)),
      cut: walls.flatMap((wall) => splitWall(wall, openings)),
    };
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
