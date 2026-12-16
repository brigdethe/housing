import { isStraight } from './walls.js';

// These functions expect walls that have been through connectFloor, so walls
// meet only at their ends. Points always run clockwise on screen (x right, z down).

const keyOf = (p) => `${p.x},${p.z}`;

// Twice the signed area: positive when the points run clockwise on screen.
function turning(points) {
  const [origin] = points;
  let sum = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    sum += (p.x - origin.x) * (q.z - origin.z) - (q.x - origin.x) * (p.z - origin.z);
  });
  return sum;
}

export function polygonArea(points) {
  return points.length < 3 ? 0 : Math.abs(turning(points)) / 2;
}

// Walks round every face of the wall graph. Each wall has two sides, one per
// direction. Rooms run clockwise; the outside of each connected group runs the other way.
function walkFaces(walls) {
  const leaving = new Map();
  const sides = walls.flatMap((wall) => {
    const there = { wall, from: wall.a, to: wall.b, face: null };
    const back = { wall, from: wall.b, to: wall.a, face: null };
    there.twin = back;
    back.twin = there;
    return [there, back];
  });
  for (const side of sides) {
    side.angle = Math.atan2(side.to.z - side.from.z, side.to.x - side.from.x);
    const key = keyOf(side.from);
    if (!leaving.has(key)) leaving.set(key, []);
    leaving.get(key).push(side);
  }
  for (const around of leaving.values()) {
    around.sort((p, q) => p.angle - q.angle);
    around.forEach((side, i) => {
      side.twin.next = around[(i + around.length - 1) % around.length];
    });
  }
  const faces = [];
  for (const start of sides) {
    if (start.face) continue;
    const face = [];
    for (let side = start; !side.face; side = side.next) {
      side.face = face;
      face.push(side.from);
    }
    faces.push(face);
  }
  return { sides, faces };
}

// Faces left once loose ends and linking walls, which have one face on both sides, are gone.
function closedFaces(walls) {
  let left = walls;
  for (;;) {
    const { sides, faces } = walkFaces(left);
    const loose = new Set(sides.filter((side) => side.face === side.twin.face).map((side) => side.wall));
    if (loose.size === 0) return faces;
    left = left.filter((wall) => !loose.has(wall));
  }
}

export function findRooms(walls) {
  return closedFaces(walls)
    .filter((face) => turning(face) > 0)
    .map((face) => ({ points: face.map((p) => ({ x: p.x, z: p.z })), area: polygonArea(face) }));
}

// Splits a loop that passes a corner more than once into loops that don't.
function splitAtRepeats(points) {
  const loops = [];
  const path = [];
  for (const point of points) {
    const seen = path.findIndex((p) => keyOf(p) === keyOf(point));
    if (seen >= 0) loops.push(path.splice(seen));
    path.push(point);
  }
  loops.push(path);
  return loops;
}

export function removeStraightPoints(points) {
  const kept = [...points];
  for (let i = 0; i < kept.length && kept.length > 2; ) {
    const before = kept[(i + kept.length - 1) % kept.length];
    const after = kept[(i + 1) % kept.length];
    if (isStraight(kept[i], before, after)) kept.splice(i, 1);
    else i += 1;
  }
  return kept;
}

export function contains(loop, p) {
  let inside = false;
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length];
    if (a.z > p.z !== b.z > p.z && p.x < a.x + ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z)) inside = !inside;
  });
  return inside;
}

export function findOutlines(walls) {
  const groups = closedFaces(walls)
    .filter((face) => turning(face) < 0)
    .map((face) => splitAtRepeats([...face].reverse()));
  // Groups never touch, so any one point tells whether a whole group is inside another.
  return groups
    .filter((group) => !groups.some((other) => other !== group && other.some((loop) => contains(loop, group[0][0]))))
    .flat()
    .map(removeStraightPoints)
    .filter((loop) => loop.length > 2)
    .map((loop) => loop.map((p) => ({ x: p.x, z: p.z })));
}
