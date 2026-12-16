import { LIMITS, distance, findOpeningSlot, onGrid, pointOnWall, wallLength } from './house.js';
import { findOutlines } from './rooms.js';
import { connectFloor, isSamePlace, isSamePoint, isStraight, nearestOnLine, runsBackwards, seatInTurn } from './walls.js';

// Every change a person can make. Edits never change the house they are given,
// and return that same house when they have no effect or a house file couldn't hold the result.

const SHORTEST_WALL = 0.5;
const SMALLEST_ROOM = 1;
const ROOFS = ['none', 'flat', 'gable', 'hip'];
const EPS = 1e-9;

const samePoint = (p, q) => p.x === q.x && p.z === q.z;

// Whether two pieces of house data hold the same values.
function sameData(p, q) {
  if (p === q) return true;
  if (typeof p !== 'object' || typeof q !== 'object' || p === null || q === null) return false;
  const keys = Object.keys(p);
  return keys.length === Object.keys(q).length && keys.every((key) => sameData(p[key], q[key]));
}

// Which floors differ between two houses, and whether the roof does.
export function changedParts(before, after) {
  const floors = after.floors.map((floor, i) => !sameData(before.floors[i], floor));
  if (before.stairs !== after.stairs) {
    const flights = (house, level) => house.stairs.filter((s) => s.floor === level);
    for (const { floor } of [...before.stairs, ...after.stairs]) {
      if (after.floors[floor] && !sameData(flights(before, floor), flights(after, floor))) floors[floor] = true;
    }
  }
  return { floors, roof: before.roof !== after.roof };
}

// False for anything that isn't a number, too.
const isInReach = ({ x, z }) => Math.abs(x) <= LIMITS.reach && Math.abs(z) <= LIMITS.reach;
const isFull = ({ walls, openings }) => walls.length > LIMITS.walls || openings.length > LIMITS.openings;

// Puts changed walls and openings on a floor and tidies it.
function changeFloor(house, floor, changes, nextId = house.nextId) {
  const before = house.floors[floor];
  const after = { ...before, ...changes };
  // Checked first because connecting never moves a wall further out, and might never finish
  // with a point that isn't a number.
  if (!after.walls.every(({ a, b }) => isInReach(a) && isInReach(b))) return house;
  const connected = connectFloor(after, nextId);
  if (sameData(connected.floor, before) || isFull(connected.floor)) return house;
  return { ...house, nextId: connected.nextId, floors: house.floors.map((data, i) => (i === floor ? connected.floor : data)) };
}

function addLines(house, floor, lines) {
  if (lines.length === 0) return house;
  const added = lines.map(([a, b], i) => ({ id: `w${house.nextId + i}`, a, b }));
  const walls = [...house.floors[floor].walls, ...added];
  return changeFloor(house, floor, { walls }, house.nextId + lines.length);
}

const loopLines = (points) => points.map((point, i) => [point, points[(i + 1) % points.length]]);

// The lines a new wall or room is made of, or none when it is too small to draw.
export const wallLines = (a, b) => (distance(a, b) < SHORTEST_WALL - EPS ? [] : [[a, b]]);

export function roomLines(cornerA, cornerB) {
  const [left, right] = [Math.min(cornerA.x, cornerB.x), Math.max(cornerA.x, cornerB.x)];
  const [top, bottom] = [Math.min(cornerA.z, cornerB.z), Math.max(cornerA.z, cornerB.z)];
  if (Math.min(right - left, bottom - top) < SMALLEST_ROOM - EPS) return [];
  return loopLines([{ x: left, z: top }, { x: right, z: top }, { x: right, z: bottom }, { x: left, z: bottom }]);
}

export const addWall = (house, floor, a, b) => addLines(house, floor, wallLines(a, b));
export const addRoom = (house, floor, cornerA, cornerB) => addLines(house, floor, roomLines(cornerA, cornerB));

export function addOpening(house, floor, type, wallId, offset) {
  const data = house.floors[floor];
  const slot = findOpeningSlot(data, wallId, type, offset);
  if (slot === null) return house;
  const opening = { id: `o${house.nextId}`, wallId, type, offset: slot, flip: false };
  return changeFloor(house, floor, { openings: [...data.openings, opening] }, house.nextId + 1);
}

function changeOpening(house, floor, id, changes) {
  const openings = house.floors[floor].openings.map((o) => (o.id === id ? { ...o, ...changes } : o));
  return changeFloor(house, floor, { openings });
}

export function moveOpening(house, floor, id, wallId, offset) {
  const data = house.floors[floor];
  const opening = data.openings.find((o) => o.id === id);
  if (!opening) return house;
  const slot = findOpeningSlot(data, wallId, opening.type, offset, id);
  if (slot === null) return house;
  const [from, to] = [opening.wallId, wallId].map((wall) => data.walls.find((w) => w.id === wall));
  // On a wall drawn the other way, flipping keeps the swing on the same side of the plan.
  const flip = runsBackwards(from, to) ? !opening.flip : opening.flip;
  return changeOpening(house, floor, id, { wallId, offset: slot, flip });
}

export function flipDoor(house, floor, id) {
  const opening = house.floors[floor].openings.find((o) => o.id === id);
  return opening?.type === 'door' ? changeOpening(house, floor, id, { flip: !opening.flip }) : house;
}

// Whether another flight already has this place and turn.
export const isStairSpotTaken = (house, { id, x, z, turn, floor }) =>
  house.stairs.some((other) => other.floor === floor && other.id !== id && other.x === x && other.z === z && other.turn === turn);

// The flight that would be placed at a point, or null when the same one already stands there.
export function stairsAt(house, point, floor = 0) {
  if (!Number.isInteger(floor) || !house.floors[floor]) return null;
  const stairs = { floor, x: onGrid(point.x), z: onGrid(point.z), turn: 0 };
  return isStairSpotTaken(house, stairs) ? null : stairs;
}

export function addStairs(house, point, floor = 0) {
  const spot = stairsAt(house, point, floor);
  if (!spot || house.stairs.length >= LIMITS.stairs || !isInReach(spot)) return house;
  const stairs = { id: `s${house.nextId}`, ...spot };
  const connected = house.floors[floor + 1] ? house : addFloor(house);
  return { ...connected, nextId: house.nextId + 1, stairs: [...house.stairs, stairs] };
}

function changeStairs(house, id, changes) {
  const old = house.stairs.find((s) => s.id === id);
  const stairs = { ...old, ...changes };
  if (!old || sameData(stairs, old) || !isInReach(stairs) || isStairSpotTaken(house, stairs)) return house;
  return { ...house, stairs: house.stairs.map((s) => (s === old ? stairs : s)) };
}

export function moveStairs(house, id, point) {
  return changeStairs(house, id, { x: onGrid(point.x), z: onGrid(point.z) });
}

// Turns a flight to the next turn that no other one at its place has.
export function rotateStairs(house, id) {
  const old = house.stairs.find((s) => s.id === id);
  if (!old) return house;
  const turn = [1, 2, 3].map((by) => (old.turn + by) % 4).find((next) => !isStairSpotTaken(house, { ...old, turn: next }));
  return turn === undefined ? house : changeStairs(house, id, { turn });
}

// The walls in line with `wall` and joined to it end to end, itself included.
// Junctions split a straight wall into pieces; this gathers them again.
function straightRun(walls, wall) {
  const run = new Set([wall]);
  // A set also visits the walls added to it along the way.
  for (const piece of run) {
    for (const [end, far] of [[piece.a, piece.b], [piece.b, piece.a]]) {
      for (const other of walls) {
        const next = samePoint(other.a, end) ? other.b : samePoint(other.b, end) ? other.a : null;
        if (next && isStraight(end, far, next)) run.add(other);
      }
    }
  }
  return [...run];
}

const isOn = (p, wall) => isStraight(p, wall.a, wall.b);
const middle = (wall) => pointOnWall(wall, wallLength(wall) / 2);

// The walls an opening may sit on after wall ends move: its own, and any piece of
// the same straight run whose junction has moved past the opening's old centre.
function wallsForOpening(oldWalls, oldWall, offset, movedWall) {
  const length = wallLength(oldWall);
  const along = (p) =>
    ((p.x - oldWall.a.x) * (oldWall.b.x - oldWall.a.x) + (p.z - oldWall.a.z) * (oldWall.b.z - oldWall.a.z)) / length;
  const spansCentre = ({ a, b }) =>
    Math.min(along(a), along(b)) <= offset + EPS && Math.max(along(a), along(b)) >= offset - EPS;

  const own = movedWall.get(oldWall);
  const others = straightRun(oldWalls, oldWall).filter((wall) => wall !== oldWall).map((wall) => movedWall.get(wall));
  // An end dragged past the next junction folds the wall back over its neighbour.
  const folded = !spansCentre(own) && others.some((wall) => isOn(middle(own), wall) || isOn(middle(wall), own));
  return [...(folded ? [] : [own]), ...others.filter(spansCentre)];
}

// Moves wall ends to where `movePoint` puts them, and the openings to match.
function moveEnds(house, floor, movePoint) {
  const { walls: oldWalls, openings: oldOpenings } = house.floors[floor];
  const walls = oldWalls.map((wall) => ({ ...wall, a: movePoint(wall.a), b: movePoint(wall.b) }));
  const movedWall = new Map(oldWalls.map((wall, i) => [wall, walls[i]]));

  // A wall keeps its openings as they are unless its two ends moved differently.
  const keepsShape = (wall) => {
    const { a, b } = movedWall.get(wall);
    return distance({ x: a.x - wall.a.x, z: a.z - wall.a.z }, { x: b.x - wall.b.x, z: b.z - wall.b.z }) <= EPS;
  };

  const openings = seatInTurn(oldOpenings, (opening, seated, mustStay) => {
    const oldWall = oldWalls.find((wall) => wall.id === opening.wallId);
    if (keepsShape(oldWall)) return opening;
    const centre = pointOnWall(oldWall, opening.offset);
    let best = null;
    for (const wall of wallsForOpening(oldWalls, oldWall, opening.offset, movedWall)) {
      const { along } = nearestOnLine(centre, wall.a, wall.b);
      const offset = findOpeningSlot({ walls, openings: seated }, wall.id, opening.type, along);
      if (offset === null) continue;
      const gap = distance(pointOnWall(wall, offset), centre);
      if (!best || gap < best.gap - EPS) best = { wall, offset, gap, stays: isSamePlace(offset, along) };
    }
    if (!best || (mustStay && !best.stays)) return null;
    const flip = runsBackwards(oldWall, best.wall) ? !opening.flip : opening.flip;
    return { ...opening, wallId: best.wall.id, offset: best.offset, flip };
  });
  return changeFloor(house, floor, { walls, openings });
}

export function moveWall(house, floor, id, dx, dz) {
  const { walls } = house.floors[floor];
  const wall = walls.find((w) => w.id === id);
  if (!wall) return house;
  const ends = straightRun(walls, wall).flatMap(({ a, b }) => [a, b]);
  return moveEnds(house, floor, (p) => (ends.some((end) => samePoint(end, p)) ? { x: p.x + dx, z: p.z + dz } : p));
}

// Moves every wall end at `from`.
export function moveWallEnd(house, floor, from, to) {
  const movePoint = (p) => (isSamePoint(p, from) ? to : p);
  const leavesShort = house.floors[floor].walls.some((wall) => {
    const length = distance(movePoint(wall.a), movePoint(wall.b));
    return length < SHORTEST_WALL - EPS && length < wallLength(wall) - EPS;
  });
  return leavesShort ? house : moveEnds(house, floor, movePoint);
}

export function removePart(house, { kind, id, floor }) {
  const without = (parts) => parts.filter((part) => part.id !== id);
  if (kind === 'stairs') {
    const stairs = without(house.stairs);
    return stairs.length === house.stairs.length ? house : { ...house, stairs };
  }
  const { walls, openings } = house.floors[floor];
  // Connecting the floor also drops the openings of a removed wall.
  if (kind === 'wall') return changeFloor(house, floor, { walls: without(walls) });
  if (kind === 'opening') return changeFloor(house, floor, { openings: without(openings) });
  return house;
}

export function addFloor(house) {
  return { ...house, floors: [...house.floors, { walls: [], openings: [] }] };
}

export function removeTopFloor(house) {
  if (house.floors.length === 1) return house;
  const floors = house.floors.slice(0, -1);
  return { ...house, floors, stairs: house.stairs.filter((s) => s.floor + 1 < floors.length) };
}

export function isFloorEmpty(house, floor) {
  return house.floors[floor].walls.length === 0 && !house.stairs.some((s) => s.floor === floor);
}

function canFill(house, floor) {
  return floor > 0 && house.floors[floor] && isFloorEmpty(house, floor) && house.floors[floor - 1].walls.length;
}

export function duplicateFloor(house, floor) {
  if (!canFill(house, floor)) return house;
  const source = house.floors[floor - 1];
  let { nextId } = house;
  const ids = new Map(source.walls.map(({ id }) => [id, `w${nextId++}`]));
  const walls = source.walls.map(({ id, a, b }) => ({ id: ids.get(id), a: { ...a }, b: { ...b } }));
  const openings = source.openings.map((o) => ({ ...o, id: `o${nextId++}`, wallId: ids.get(o.wallId) }));
  const floors = house.floors.slice();
  floors[floor] = { walls, openings };
  return { ...house, floors, nextId };
}

export function copyOutsideWalls(house, floor = 1) {
  if (!canFill(house, floor)) return house;
  return addLines(house, floor, findOutlines(house.floors[floor - 1].walls).flatMap(loopLines));
}

export function setRoof(house, roof) {
  return roof === house.roof || !ROOFS.includes(roof) ? house : { ...house, roof };
}
