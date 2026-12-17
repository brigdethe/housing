import { reconcileRoof } from './model/roof.js';
import { accessoryList, FLOOR_LIMITS, validSize, SIZES, LIMITS, LINTEL, distance, findOpeningSlot, fitUnder, isCutout, onGrid, pointOnWall, wallLength } from './house.js';
import { attachedTo } from './support.js';
import { inside, reconcileNames, spaceById, spaces } from './spaces.js';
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
  // The ground belongs to Floor 1.
  if (!sameData(before.outside, after.outside)) floors[0] = true;
  if (before.stairs !== after.stairs) {
    const flights = (house, level) => house.stairs.filter((s) => s.floor === level);
    for (const { floor } of [...before.stairs, ...after.stairs]) {
      if (after.floors[floor] && !sameData(flights(before, floor), flights(after, floor))) floors[floor] = true;
    }
  }
  return { floors, roof: before.roof !== after.roof || !sameData(before.roofSections, after.roofSections) };
}

// False for anything that isn't a number, too.
const isInReach = ({ x, z }) => Math.abs(x) <= LIMITS.reach && Math.abs(z) <= LIMITS.reach;
const isFull = ({ walls, openings }) => walls.length > LIMITS.walls || openings.length > LIMITS.openings;

// Puts changed walls and openings on a floor and tidies it.
export function changeFloor(house, floor, changes, nextId = house.nextId) {
  const before = house.floors[floor];
  const after = { ...before, ...changes };
  // Checked first because connecting never moves a wall further out, and might never finish
  // with a point that isn't a number.
  if (!after.walls.every(({ a, b }) => isInReach(a) && isInReach(b))) return house;
  const connected = connectFloor(after, nextId);
  if (sameData(connected.floor, before) || isFull(connected.floor)) return house;
  const floors = house.floors.map((data, i) => (i === floor ? reconcileNames(before, connected.floor) : data));
  const sameWalls = before.walls.length === connected.floor.walls.length &&
    before.walls.every((wall, i) => wall.id === connected.floor.walls[i].id);
  return reconcileRoof({ ...house, nextId: connected.nextId, floors }, sameWalls ? house : null);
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
  const slot = findOpeningSlot(data, wallId, opening, offset, id);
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
export function stairsAt(house, point, floor = 0, snapped = false) {
  if (!Number.isInteger(floor) || !house.floors[floor]) return null;
  const stairs = { floor, x: snapped ? point.x : onGrid(point.x), z: snapped ? point.z : onGrid(point.z), turn: 0 };
  return isStairSpotTaken(house, stairs) ? null : stairs;
}

export function addStairs(house, point, floor = 0, snapped = false) {
  const spot = stairsAt(house, point, floor, snapped);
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

export function moveStairs(house, id, point, snapped = false) {
  return changeStairs(house, id, { x: snapped ? point.x : onGrid(point.x), z: snapped ? point.z : onGrid(point.z) });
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
export function straightRun(walls, wall) {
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
      const offset = findOpeningSlot({ walls, openings: seated }, wall.id, opening, along);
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

export function toggleBearing(house, floor, id) {
  const walls = house.floors[floor].walls.map((wall) => wall.id === id ? { ...wall, bearing: !wall.bearing } : wall);
  return changeFloor(house, floor, { walls });
}

function setAccessories(house, floor, key, items, nextId = house.nextId) {
  const floors = house.floors.slice();
  const data = { ...floors[floor] };
  if (items.length > LIMITS[key] || sameData(data[key] ?? [], items)) return house;
  if (items.length) data[key] = items;
  else delete data[key];
  floors[floor] = data;
  return reconcileRoof({ ...house, floors, nextId });
}

export function addColumn(house, floor, { x, z }, snapped = false) {
  const column = { id: `c${house.nextId}`, x: snapped ? x : onGrid(x), z: snapped ? z : onGrid(z) };
  if (!isInReach(column)) return house;
  return setAccessories(house, floor, 'columns', [...(house.floors[floor].columns ?? []), column], house.nextId + 1);
}

export function addBalcony(house, floor, from, to) {
  const lines = roomLines(from, to);
  if (!lines.length || !isInReach(from) || !isInReach(to)) return house;
  const balcony = { id: `b${house.nextId}`, a: lines[0][0], b: lines[2][0] };
  return setAccessories(house, floor, 'balconies', [...(house.floors[floor].balconies ?? []), balcony], house.nextId + 1);
}

export function moveAccessory(house, { kind, id, floor }, dx, dz) {
  const key = accessoryList[kind];
  const shift = (p) => ({ ...p, x: p.x + dx, z: p.z + dz });
  const items = (house.floors[floor][key] ?? []).map((p) => {
    if (p.id !== id) return p;
    return kind === 'column' ? shift(p) : { ...p, a: shift(p.a), b: shift(p.b) };
  });
  if (items.some((p) => p.a ? !isInReach(p.a) || !isInReach(p.b) : !isInReach(p))) return house;
  return setAccessories(house, floor, key, items);
}

export function removePart(house, { kind, id, floor }) {
  const without = (parts) => parts.filter((part) => part.id !== id);
  const key = accessoryList[kind];
  if (key) return setAccessories(house, floor, key, without(house.floors[floor][key] ?? []));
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
  return reconcileRoof({ ...house, floors, stairs: house.stairs.filter((s) => s.floor + 1 < floors.length) });
}

export function isFloorEmpty(house, floor) {
  const { walls, columns, balconies } = house.floors[floor];
  return !walls.length && !columns?.length && !balconies?.length && !house.stairs.some((s) => s.floor === floor);
}

function canFill(house, floor) {
  return floor > 0 && house.floors[floor] && isFloorEmpty(house, floor) && house.floors[floor - 1].walls.length;
}

export function setConstruction(house, floor, settings) {
  const data = house.floors[floor];
  if (!data) return house;
  const next = { ...data };
  for (const key of Object.keys(FLOOR_LIMITS)) {
    const value = settings[key] === undefined ? data[key] ?? SIZES[key] : settings[key];
    if (!validSize(key, value)) return house;
    if (value === SIZES[key]) delete next[key];
    else next[key] = value;
  }
  if (sameData(data, next)) return house;
  const cap = (next.wallHeight ?? SIZES.wallHeight) - LINTEL;
  next.openings = data.openings.map((opening) => (isCutout(opening) ? fitUnder(opening, cap) : opening));
  const floors = house.floors.slice();
  floors[floor] = next;
  return reconcileRoof({ ...house, floors }, house);
}

export function duplicateFloor(house, floor) {
  if (!canFill(house, floor)) return house;
  const source = house.floors[floor - 1];
  let { nextId } = house;
  const ids = new Map(source.walls.map(({ id }) => [id, `w${nextId++}`]));
  const walls = source.walls.map(({ id, a, b, ...props }) => ({ ...props, id: ids.get(id), a: { ...a }, b: { ...b } }));
  // Steps start on the ground.
  const openings = source.openings.map(({ steps, ...o }) => ({ ...o, id: `o${nextId++}`, wallId: ids.get(o.wallId) }));
  const floors = house.floors.slice();
  floors[floor] = { ...source, walls, openings };
  delete floors[floor].balconies;
  if (source.columns) floors[floor].columns = source.columns.map((p) => ({ ...p, id: `c${nextId++}` }));
  if (source.roomNames) floors[floor].roomNames = source.roomNames.map(({ name, wallIds }) =>
    ({ name, wallIds: wallIds.map((id) => ids.get(id)) }));
  return reconcileRoof({ ...house, floors, nextId });
}

export function copyOutsideWalls(house, floor = 1) {
  if (!canFill(house, floor)) return house;
  const source = house.floors[floor - 1];
  const boundary = findOutlines(source.walls).flatMap(loopLines);
  const outer = source.walls.filter(({ a, b }) => boundary.some(([p, q]) =>
    nearestOnLine(a, p, q).gap < 2e-6 && nearestOnLine(b, p, q).gap < 2e-6));
  if (!outer.length) return house;
  // The copied shell is full height. Duplicate floor keeps the heights.
  const walls = outer.map(({ height, rail, ...wall }, i) => ({ ...wall, id: `w${house.nextId + i}` }));
  const next = changeFloor(house, floor, { walls }, house.nextId + walls.length);
  return next === house ? house : setConstruction(next, floor, { ...SIZES, ...source });
}

export function setRoof(house, roof) {
  if (!ROOFS.includes(roof) || (roof === house.roof && !house.roofSections)) return house;
  const next = { ...house, roof };
  delete next.roofSections;
  return next;
}

// Exact edits and whole-room drags preserve the wall graph. A merge or a
// crossing would invalidate the selected dimensions or destroy a neighbour.
function reshape(house, floor, transform) {
  const before = house.floors[floor];
  const next = moveEnds(house, floor, transform);
  const after = next.floors[floor];
  if (next === house || before.openings.length !== after.openings.length || before.walls.length !== after.walls.length) return house;
  const host = new Map(before.openings.map((opening) => [opening.id, opening.wallId]));
  if (after.openings.some((opening) => host.get(opening.id) !== opening.wallId)) return house;
  const walls = new Map(after.walls.map((wall) => [wall.id, wall]));
  for (const old of before.walls) {
    const wall = walls.get(old.id);
    if (!wall || distance(transform(old.a), wall.a) > 1e-6 || distance(transform(old.b), wall.b) > 1e-6 ||
      wallLength(wall) < Math.min(SHORTEST_WALL, wallLength(old)) - 1e-6) return house;
  }
  if (spaces(before).length !== spaces(after).length) return house;
  for (const room of spaces(before)) {
    const moved = spaceById(after, room.id);
    // A leap past the opposite side can reverse a neighbour without
    // changing its wall ids. Keep the clockwise boundary order intact.
    if (!moved || moved.wallIds[(moved.wallIds.indexOf(room.wallIds[0]) + 1) % moved.wallIds.length] !== room.wallIds[1] ||
      moved.holes.length !== room.holes.length ||
      !room.holes.every((hole) => moved.holes.some((other) => other.id === hole.id))) return house;
  }
  return next;
}

export function resizeWall(house, floor, id, length) {
  const wall = house.floors[floor].walls.find((item) => item.id === id);
  if (!wall || !Number.isFinite(length) || length < SHORTEST_WALL) return house;
  const end = pointOnWall(wall, length);
  return reshape(house, floor, (p) => samePoint(p, wall.b) ? end : p);
}

export function resizeRoom(house, floor, id, width, depth) {
  const room = spaceById(house.floors[floor], id);
  if (!room?.box || ![width, depth].every((n) => Number.isFinite(n) && n >= SMALLEST_ROOM)) return house;
  const { origin, x, z, width: w, depth: d } = room.box;
  const scale = (p, axis, ratio) => ((p.x - origin.x) * axis.x + (p.z - origin.z) * axis.z) * ratio;
  const next = reshape(house, floor, (p) => {
    if (!room.points.some((q) => samePoint(p, q))) return p;
    const u = scale(p, x, width / w);
    const v = scale(p, z, depth / d);
    return { x: origin.x + u * x.x + v * z.x, z: origin.z + u * x.z + v * z.z };
  });
  const box = spaceById(next.floors[floor], id)?.box;
  return box && Math.abs(box.width - width) <= 2e-6 && Math.abs(box.depth - depth) <= 2e-6 ? next : house;
}

export function moveRoom(house, floor, id, dx, dz) {
  const room = spaceById(house.floors[floor], id);
  if (!room || ![dx, dz].every(Number.isFinite)) return house;
  const shift = (p) => ({ ...p, x: p.x + dx, z: p.z + dz });
  // A ray cast is ambiguous at vertices. A disconnected room keeps every
  // boundary joint, including junctions on its straight edges.
  const nested = room.holes.flatMap((hole) => hole.points);
  const next = reshape(house, floor, (p) => {
    if (nested.some((q) => samePoint(p, q))) return p;
    return room.points.some((q) => samePoint(p, q)) || inside(room, p) ? shift(p) : p;
  });
  if (next === house) return house;
  const stairs = house.stairs.map((s) => s.floor === floor && inside(room, s) ? shift(s) : s);
  const columns = house.floors[floor].columns?.map((p) => inside(room, p) ? shift(p) : p);
  if (columns?.some((p) => !isInReach(p))) return house;
  const moved = columns ? setAccessories(next, floor, 'columns', columns) : next;
  const data = house.floors[floor];
  const boundary = data.walls.filter((wall) => room.wallIds.includes(wall.id));
  const decks = data.balconies?.map((deck) => attachedTo(data.walls, deck, boundary)
    ? { ...deck, a: shift(deck.a), b: shift(deck.b) } : deck);
  if (decks?.some((d) => !isInReach(d.a) || !isInReach(d.b))) return house;
  const result = { ...(decks ? setAccessories(moved, floor, 'balconies', decks) : moved), stairs };
  return stairs.some((s) => !isInReach(s) || isStairSpotTaken(result, s)) ? house : result;
}
