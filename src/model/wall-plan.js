import { SIZES, pointOnWall, sizeOf, step, unit, wallLength } from '../house.js';
import { findOutlines } from '../rooms.js';
import { isStraight } from '../walls.js';
import { combine, strip, toRings } from './shapes.js';

// Joins a floor's walls into plan areas, as polygon-clipping data described in shapes.js.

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
function shapeCorner(end, next, HALF) {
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
function wallPieces(walls, HALF, isAround = () => true) {
  const endsOf = new Map(walls.map((wall) => [wall, []]));
  for (const ends of findJunctions(walls)) {
    const around = ends.filter((end) => isAround(end.wall));
    const fitted = around.length > 1 ? around : ends;
    const ahead = ends.length === 1 ? -HALF : 0;
    for (const end of ends) {
      end.right = [step(end.point, end.way, ahead, HALF)];
      end.left = [step(end.point, end.way, ahead, -HALF)];
    }
    if (fitted.length > 1) fitted.forEach((end, i) => shapeCorner(end, fitted[(i + 1) % fitted.length], HALF));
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
export function outerArea(walls, thickness = SIZES.wallThickness) {
  const around = outlineWalls(walls);
  if (around.length === 0) return [];
  try {
    return combine('union', ...wallPieces(around, thickness / 2)).map(([outside]) => [outside]);
  } catch {
    return findOutlines(walls).map(toRings);
  }
}

const reach = (opening) => {
  const half = sizeOf(opening).width / 2;
  return [opening.offset - half, opening.offset + half];
};

// A wall's rectangle, run on past both ends, in the parts its openings leave.
function splitWall(wall, openings, HALF) {
  const cuts = openings.filter((o) => o.wallId === wall.id).map(reach).sort(([p], [q]) => p - q);
  const starts = [-HALF, ...cuts.map(([, to]) => to)];
  const stops = [...cuts.map(([from]) => from), wallLength(wall) + HALF];
  return starts.map((start, i) => strip(wall, start, stops[i], HALF));
}

export function fittedWalls(walls, thickness = SIZES.wallThickness) {
  const around = outlineWalls(walls);
  const isAround = (wall) => {
    const middle = pointOnWall(wall, wallLength(wall) / 2);
    return around.some(({ a, b }) => isStraight(middle, a, b));
  };
  return wallPieces(walls, thickness / 2, isAround);
}

// In a flat orthogonal drawing, opaque rectangles overlap at joints with
// exactly the same silhouette as mitres. If a cut extends into another
// strip (including an unconnected close neighbour), use the full boolean.
export function planStrips(data) {
  const { walls, openings, wallThickness = SIZES.wallThickness } = data;
  const half = wallThickness / 2;
  if (walls.some(({ a, b }) => a.x !== b.x && a.z !== b.z)) return null;
  for (const opening of openings) {
    const host = walls.find((w) => w.id === opening.wallId);
    const [start, end] = reach(opening).map((offset) => pointOnWall(host, offset));
    const x = start.x === end.x ? half + CUT : 0;
    const z = start.z === end.z ? half + CUT : 0;
    if (walls.some(({ id, a, b }) => id !== host.id &&
      Math.max(a.x, b.x) + half > Math.min(start.x, end.x) - x &&
      Math.min(a.x, b.x) - half < Math.max(start.x, end.x) + x &&
      Math.max(a.z, b.z) + half > Math.min(start.z, end.z) - z &&
      Math.min(a.z, b.z) - half < Math.max(start.z, end.z) + z)) return null;
  }
  return walls.flatMap((wall) => splitWall(wall, openings, half));
}

// The plan of a floor's walls: `whole` for its lines, and `cut` with the openings taken out.
export function joinWalls({ walls, openings, wallThickness = SIZES.wallThickness }) {
  const HALF = wallThickness / 2;
  try {
    const whole = combine('union', ...fittedWalls(walls, wallThickness));
    if (openings.length === 0) return { whole, cut: whole };
    const gaps = openings.map((o) => strip(walls.find((w) => w.id === o.wallId), ...reach(o), HALF + CUT));
    return { whole, cut: combine('difference', whole, ...gaps) };
  } catch {
    // The joining library can fail on awkward input. Separate walls still make a house.
    return {
      whole: walls.map((wall) => strip(wall, -HALF, wallLength(wall) + HALF, HALF)),
      cut: walls.flatMap((wall) => splitWall(wall, openings, HALF)),
    };
  }
}
