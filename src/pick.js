import { accessoryList, accessoryCorners, SIZES, distance, doorLines, pointOnWall, sizeOf, stairFootprint, unit } from './house.js';
import { spaceById } from './spaces.js';
import { isSamePoint, nearestOnLine } from './walls.js';

// Finds the part at a point of the plan, and the same part again after the house changed.
// A part is { kind, id, floor }, including a column or balcony on its own floor.

const EPS = 1e-9;


// How far a point is from an opening: the space it takes in the wall or, for a door, the
// lines of its swing. Within `lineWidth` of those counts as on them, because they are thin,
// but not on the wall beside the door.
function gapToOpening(point, wall, opening, lineWidth, HALF_WALL) {
  const centre = pointOnWall(wall, opening.offset);
  const along = unit(wall.a, wall.b);
  const [x, z] = [point.x - centre.x, point.z - centre.z];
  const ahead = Math.abs(x * along.x + z * along.z) - sizeOf(opening).width / 2;
  const aside = Math.abs(z * along.x - x * along.z) - HALF_WALL;
  const gap = Math.hypot(Math.max(ahead, 0), Math.max(aside, 0));
  if (opening.type !== 'door') return gap;
  const toLines = Math.min(...doorLines(wall, opening).map(([from, to]) => nearestOnLine(point, from, to).gap));
  return Math.min(gap, toLines <= lineWidth && aside > 0 ? 0 : toLines);
}

function gapToBox(point, corners) {
  const [[left, right], [top, bottom]] = ['x', 'z'].map((axis) => {
    const values = corners.map((corner) => corner[axis]);
    return [Math.min(...values), Math.max(...values)];
  });
  return Math.hypot(Math.max(left - point.x, 0, point.x - right), Math.max(top - point.z, 0, point.z - bottom));
}

// The nearest of some parts within `tolerance`, or null. The first of equally near ones wins.
function nearestPart(parts, gapOf, tolerance) {
  let best = null;
  for (const part of parts) {
    const gap = gapOf(part);
    if (gap <= tolerance + EPS && (!best || gap < best.gap)) best = { part, gap };
  }
  return best?.part ?? null;
}

// Finds parts at a point: call it with a kind and how far from the point the part may be.
// With 0, the part has to be right under it.
function pickerAt(house, floor, point, tolerance) {
  const { walls, openings, wallThickness = SIZES.wallThickness } = house.floors[floor];
  const HALF_WALL = wallThickness / 2;
  const wallOf = (opening) => walls.find(({ id }) => id === opening.wallId);
  const pick = (kind, parts, gapOf, reach) => {
    const part = nearestPart(parts, gapOf, reach);
    return part && { kind, id: part.id, floor };
  };
  // Walls and their ends count as being under any point of the wall's thickness.
  const accessory = (kind, reach) => pick(kind, house.floors[floor][accessoryList[kind]] ?? [],
    (item) => gapToBox(point, accessoryCorners(kind, item)), reach);
  const kinds = {
    column: (reach) => accessory('column', reach),
    balcony: (reach) => accessory('balcony', reach),
    end(reach) {
      const end = nearestPart(walls.flatMap(({ a, b }) => [a, b]), (at) => distance(at, point), Math.max(reach, HALF_WALL));
      return end && { kind: 'end', point: { x: end.x, z: end.z }, floor };
    },
    opening: (reach) => pick('opening', openings, (opening) => gapToOpening(point, wallOf(opening), opening, tolerance / 4, HALF_WALL), reach),
    stairs: (reach) => pick('stairs', house.stairs.filter((s) => s.floor === floor), (stairs) => gapToBox(point, stairFootprint(stairs)), reach),
    wall: (reach) => pick('wall', walls, ({ a, b }) => nearestOnLine(point, a, b).gap, Math.max(reach, HALF_WALL)),
  };
  return (kind, reach) => kinds[kind](reach);
}

// The part at a point that isn't a wall end. One right under the point comes before any that
// is only near.
export function pickWhole(house, floor, point, tolerance) {
  const pick = pickerAt(house, floor, point, tolerance);
  return pick('opening', 0) ?? pick('stairs', 0) ?? pick('column', 0) ?? pick('wall', 0) ?? pick('balcony', 0)
    ?? pick('opening', tolerance) ?? pick('stairs', tolerance) ?? pick('column', tolerance) ?? pick('wall', tolerance) ?? pick('balcony', tolerance);
}

// The part at a point of the plan, or null: a wall end, else a whole part,
// first right under the point and then near it. Wall ends come as { kind: 'end', point, floor }.
// They can be dragged but not selected.
export function pickPart(house, floor, point, tolerance) {
  const pick = pickerAt(house, floor, point, tolerance);
  // An end is always on its wall, so being near it has to come before being on the wall.
  return pick('end', 0) ?? pick('opening', 0) ?? pick('stairs', 0) ?? pick('column', 0) ?? pick('end', tolerance)
    ?? pickWhole(house, floor, point, tolerance);
}

// The same part after the house changed, or null when it is gone or can't be told for sure.
// Openings and stairs keep their ids. Walls can join or split, and then an id stands for
// more or less than it did. So a wall that was moved has to be right at its new `ends`, and
// any other one where it was, unless no walls joined or split at all.
export function keepPart(before, after, part, ends) {
  if (!part) return null;
  const { kind, id, floor } = part;
  const find = (parts) => parts.find((other) => other.id === id);
  if (!after.floors[floor]) return null;
  if (kind === 'group') return part.parts.every((item) => keepPart(before, after, item)) ? part : null;
  if (accessoryList[kind]) return find(after.floors[floor][accessoryList[kind]] ?? []) ? part : null;
  if (kind === 'room') return spaceById(after.floors[floor], id) ? part : null;
  if (kind === 'stairs') return find(after.stairs)?.floor === floor ? part : null;
  if (kind === 'opening') return find(after.floors[floor].openings) ? part : null;
  const [oldWalls, walls] = [before.floors[floor].walls, after.floors[floor].walls];
  const [old, wall] = [find(oldWalls), find(walls)];
  if (!old || !wall) return null;
  const oldIds = new Set(oldWalls.map((other) => other.id));
  const isSameSet = oldWalls.length === walls.length && walls.every((other) => oldIds.has(other.id));
  const [a, b] = ends ?? [old.a, old.b];
  const isInPlace = (isSamePoint(wall.a, a) && isSamePoint(wall.b, b)) || (isSamePoint(wall.a, b) && isSamePoint(wall.b, a));
  return isInPlace || (!ends && isSameSet) ? part : null;
}
