import clipping from 'polygon-clipping';
import { changeFloor, isFloorEmpty } from './edits.js';
import { LINTEL, SIZES, WALL_HEIGHTS, distance, isCutout, pointOnWall, sizeOf, wallLength } from './house.js';
import { roofSections } from './model/roof.js';
import { toRings } from './model/shapes.js';
import { contains, findOutlines } from './rooms.js';
import { spaces } from './spaces.js';
import { isStraight, nearestOnLine } from './walls.js';

// How high each wall is. `wall.height` is what someone chose, and a wall without one is full:
// as high as its floor's ceiling. The height that shows also follows from what the wall carries
// and the doors and windows in it. The choice itself stays, so it returns when those go.

const { min: LOWEST, max: HIGHEST, step: STEP } = WALL_HEIGHTS;
const EPS = 1e-6;

export const ceilingOf = ({ wallHeight = SIZES.wallHeight }) => wallHeight;
const middle = (wall) => pointOnWall(wall, wallLength(wall) / 2);
const loopLines = (loop) => loop.map((a, i) => [a, loop[(i + 1) % loop.length]]);
const gapTo = (p, loop) => Math.min(...loopLines(loop).map(([a, b]) => nearestOnLine(p, a, b).gap));

// Outside walls of the rooms below a floor, the walls its edge stands on, and load-bearing ones.
function findCarriers(house, floor) {
  const above = house.floors[floor + 1];
  const loops = above ? findOutlines(above.walls) : [];
  if (!loops.length) return new Set();
  const data = house.floors[floor];
  const reach = (data.wallThickness ?? SIZES.wallThickness) / 2;
  const upper = loops.map(toRings);
  const below = new Set(spaces(data).filter(({ points }) => {
    try {
      return clipping.intersection(toRings(points), upper).length > 0;
    } catch {
      // When in doubt the walls hold the floor up.
      return true;
    }
  }).flatMap(({ wallIds }) => wallIds));
  const outside = outsideWalls(data);
  return new Set(data.walls.filter((wall) => wall.bearing || (outside.has(wall.id) && below.has(wall.id))
    || loops.some((loop) => gapTo(middle(wall), loop) <= reach)).map(({ id }) => id));
}

function outsideWalls({ walls }) {
  const lines = findOutlines(walls).flatMap(loopLines);
  return new Set(walls.filter((wall) => lines.some(([a, b]) => isStraight(wall.a, a, b) && isStraight(wall.b, a, b))).map(({ id }) => id));
}

// The walls under each roof section of a floor.
function findRoofed(house, floor) {
  const data = house.floors[floor];
  const reach = (data.wallThickness ?? SIZES.wallThickness) + 0.01;
  const outside = outsideWalls(data);
  return roofSections(house).filter((section) => section.level === floor && section.style !== 'none').map(({ polygon }) => {
    const loop = polygon[0].slice(0, -1).map(([x, z]) => ({ x, z }));
    const walls = data.walls.filter((wall) => contains(loop, middle(wall)) || gapTo(middle(wall), loop) <= reach);
    return { walls, outside: walls.filter(({ id }) => outside.has(id)) };
  });
}

// A roof would tip over on walls that all stand in one line.
function canHoldRoof(walls) {
  const ends = walls.flatMap(({ a, b }) => [a, b]);
  if (!ends.length) return false;
  const far = ends.reduce((p, q) => distance(ends[0], q) > distance(ends[0], p) ? q : p);
  return ends.some((end) => Math.abs((far.x - ends[0].x) * (end.z - ends[0].z) - (far.z - ends[0].z) * (end.x - ends[0].x)) > EPS);
}

// What limits the heights on a floor, apart from how high its other walls are.
const contexts = new WeakMap();
function contextOf(house, floor) {
  if (!contexts.has(house)) contexts.set(house, []);
  const known = contexts.get(house);
  return known[floor] ??= {
    ceiling: ceilingOf(house.floors[floor]),
    carriers: findCarriers(house, floor),
    isTop: house.floors.slice(floor + 1).every((_, i) => isFloorEmpty(house, floor + 1 + i)),
    roofs: findRoofed(house, floor),
  };
}

function ownLimits(house, floor, wall) {
  const { ceiling, carriers, isTop, roofs } = contextOf(house, floor);
  const limits = { min: LOWEST, max: ceiling, minReason: `${LOWEST} ft is the lowest.`, maxReason: `Floor ${floor + 2} is above.` };
  if (isTop) {
    const isRoofed = roofs.some(({ walls }) => walls.includes(wall));
    if (isRoofed) limits.maxReason = 'The roof sits on top.';
    else Object.assign(limits, { max: HIGHEST, maxReason: `${HIGHEST} ft is the highest.` });
  }
  const openings = house.floors[floor].openings.filter(({ wallId }) => wallId === wall.id);
  for (const opening of openings) {
    const { type } = opening;
    const { sill, height } = sizeOf(opening);
    const top = sill + height + (isCutout(opening) ? LINTEL : 0);
    if (top >= limits.min) Object.assign(limits, { min: top, minReason: `Leaves room for the ${type}.` });
  }
  if (carriers.has(wall.id)) Object.assign(limits, { min: ceiling, minReason: `Holds up Floor ${floor + 2}.` });
  return limits;
}

const clamp = (value, { min, max }) => Math.min(max, Math.max(min, value));

// The height that shows for every wall: for each floor a map from its id.
const results = new WeakMap();
export function wallHeights(house) {
  if (results.has(house)) return results.get(house);
  const heights = house.floors.map((data, floor) => {
    const ceiling = ceilingOf(data);
    const found = new Map(data.walls.map(({ id }) => [id, ceiling]));
    // Most floors have nothing to work out.
    if (data.walls.every(({ height }) => height === undefined)) return found;
    for (const wall of data.walls) {
      if (wall.height !== undefined) found.set(wall.id, clamp(wall.height, ownLimits(house, floor, wall)));
    }
    for (const { walls, outside } of contextOf(house, floor).roofs) {
      if (canHoldRoof(walls.filter(({ id }) => found.get(id) >= ceiling))) continue;
      for (const { id } of outside) found.set(id, ceiling);
    }
    return found;
  });
  results.set(house, heights);
  return heights;
}

// How low and high a wall can go, and why no further.
export function heightLimits(house, floor, id) {
  const wall = house.floors[floor].walls.find((other) => other.id === id);
  const limits = ownLimits(house, floor, wall);
  const { ceiling, roofs } = contextOf(house, floor);
  const heights = wallHeights(house)[floor];
  const isNeeded = roofs.some(({ walls }) => walls.includes(wall)
    && !canHoldRoof(walls.filter((other) => other !== wall && heights.get(other.id) >= ceiling)));
  return isNeeded && limits.min < ceiling ? { ...limits, min: ceiling, minReason: 'Holds up the roof.' } : limits;
}

// Gives walls a height, each as far as its limits allow.
export function setWallHeights(house, floor, ids, height) {
  if (!Number.isFinite(height)) return house;
  const { ceiling } = contextOf(house, floor);
  const wanted = Math.round(height / STEP) * STEP;
  let walls = house.floors[floor].walls;
  let current = house;
  for (const id of ids) {
    const limits = heightLimits(current, floor, id);
    const value = clamp(Math.abs(height - ceiling) < EPS ? ceiling : wanted, limits);
    const wall = walls.find((other) => other.id === id);
    if (value === wallHeights(current)[floor].get(id)) continue;
    const next = { ...wall, height: value };
    if (value === ceiling) delete next.height;
    walls = walls.map((other) => (other === wall ? next : other));
    current = { ...house, floors: house.floors.map((data, i) => (i === floor ? { ...data, walls } : data)) };
  }
  return current === house ? house : changeFloor(house, floor, { walls });
}

// Says why an edit made low walls higher again, or null when it didn't.
export function restoredHeights(before, after) {
  for (const [floor, data] of after.floors.entries()) {
    if (!before.floors[floor]) continue;
    const [old, now] = [wallHeights(before)[floor], wallHeights(after)[floor]];
    const wall = data.walls.find(({ id, height }) => height < now.get(id) && old.get(id) < now.get(id));
    if (!wall) continue;
    const { minReason } = heightLimits(after, floor, wall.id);
    return `A low wall on Floor ${floor + 1} is higher again. ${minReason}`;
  }
  return null;
}
