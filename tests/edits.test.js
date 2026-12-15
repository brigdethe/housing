import { addFloor } from '../src/edits.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, createHouse, doorSwing, findOpeningSlot, pointOnWall, wallLength } from '../src/house.js';
import { connectFloor } from '../src/walls.js';
import { findOutlines, findRooms } from '../src/rooms.js';
import { exampleHouse } from '../src/example.js';
import {
  addOpening, addRoom, addStairs, addWall, changedParts, copyOutsideWalls, flipDoor, moveOpening, moveStairs, moveWall,
  moveWallEnd, removePart, rotateStairs, setRoof,
} from '../src/edits.js';

const p = (x, z) => ({ x, z });
const room = () => addRoom(createHouse(), 0, p(0, 0), p(10, 12));
// Freezes a house all the way down, so any edit that changes its input throws.
const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};
const areas = (house, floor = 0) => findRooms(house.floors[floor].walls).map((r) => r.area).sort((m, n) => m - n);
const between = (house, a, b) =>
  house.floors[0].walls.find((w) => [[w.a, w.b], [w.b, w.a]].some(([s, e]) => s.x === a.x && s.z === a.z && e.x === b.x && e.z === b.z));
const openingPoints = ({ floors: [{ walls, openings }] }) =>
  openings.map((o) => pointOnWall(walls.find((w) => w.id === o.wallId), o.offset));
// A 20 x 24 ft room with a divider across it at z = 12.
const divided = () => addWall(addRoom(createHouse(), 0, p(0, 0), p(20, 24)), 0, p(0, 12), p(20, 12));
const divider = (house) => between(house, p(0, 12), p(20, 12));

test('neighbouring rooms share a wall', () => {
  const house = addRoom(room(), 0, p(10, 0), p(20, 12));
  assert.equal(house.floors[0].walls.length, 7);
});
test('a click without a drag changes nothing', () => {
  const house = createHouse();
  assert.equal(addWall(house, 0, p(3, 3), p(3, 3)), house);
  assert.equal(addRoom(house, 0, p(3, 3), p(3, 9)), house);
});
test('moving a wall keeps the room closed', () => {
  const house = room();
  const right = house.floors[0].walls.find(w => w.a.x === 10 && w.b.x === 10);
  const moved = moveWall(house, 0, right.id, 2, 0);
  assert.equal(findRooms(moved.floors[0].walls)[0].area, 144);
  assert.equal(findRooms(house.floors[0].walls)[0].area, 120);
});
test('removing a wall removes its door', () => {
  const house = room(), id = house.floors[0].walls[0].id;
  const withDoor = addOpening(house, 0, 'door', id, 5);
  assert.equal(withDoor.floors[0].openings.length, 1);
  assert.equal(removePart(withDoor, { kind: 'wall', id, floor: 0 }).floors[0].openings.length, 0);
});
test('copy outside walls leaves out dividers, doors and windows', () => {
  const upper = copyOutsideWalls(exampleHouse()).floors[1];
  assert.equal(upper.walls.length, 4);
  assert.equal(upper.openings.length, 0);
});
test('stairs turn a quarter at a time', () => {
  let house = addStairs(createHouse(), p(5, 8));
  for (let i = 0; i < 4; i++) house = rotateStairs(house, house.stairs[0].id);
  assert.equal(house.stairs[0].turn, 0);
});

test('the shortest wall is 0.5 ft and the smallest room 1 ft', () => {
  const house = createHouse();
  assert.equal(addWall(house, 0, p(0, 0), p(0.49, 0)), house);
  assert.equal(addWall(house, 0, p(0, 0), p(0.5, 0)).floors[0].walls.length, 1);
  assert.equal(addRoom(house, 0, p(0, 0), p(0.9, 5)), house);
  assert.deepEqual(areas(addRoom(house, 0, p(5, 1), p(0, 0))), [5]);
});
test('edits with no effect return the same house', () => {
  const house = freeze(setRoof(addStairs(exampleHouse(), p(10, 12)), 'hip'));
  const { walls, openings } = house.floors[0];
  const door = openings.find((o) => o.type === 'door');
  const window = openings.find((o) => o.type === 'window');
  const [stairs] = house.stairs;
  const same = {
    'wall over a wall': addWall(house, 0, p(0, 0), p(0, 24)),
    'wall over several pieces, backwards': addWall(house, 0, p(36, 0), p(0, 0)),
    'wall over part of a wall': addWall(house, 0, p(5, 24), p(9, 24)),
    'room over a room': addRoom(house, 0, p(36, 12), p(20, 0)),
    'room over the outside': addRoom(house, 0, p(0, 0), p(36, 24)),
    'opening on an unknown wall': addOpening(house, 0, 'door', 'w999', 5),
    'unknown opening': moveOpening(house, 0, 'o999', walls[0].id, 5),
    'opening to an unknown wall': moveOpening(house, 0, door.id, 'w999', 5),
    'opening to where it is': moveOpening(house, 0, door.id, door.wallId, door.offset),
    'flip an unknown door': flipDoor(house, 0, 'o999'),
    'flip a window': flipDoor(house, 0, window.id),
    'move unknown stairs': moveStairs(house, 's999', p(1, 1)),
    'stairs to the same grid point': moveStairs(house, stairs.id, p(10.2, 11.9)),
    'rotate unknown stairs': rotateStairs(house, 's999'),
    'move an unknown wall': moveWall(house, 0, 'w999', 2, 0),
    'zero wall move': moveWall(house, 0, walls[0].id, 0, 0),
    'zero end move': moveWallEnd(house, 0, p(20, 0), p(20, 0)),
    'no end there': moveWallEnd(house, 0, p(3, 3), p(4, 4)),
    'remove an unknown wall': removePart(house, { kind: 'wall', id: 'w999', floor: 0 }),
    'remove an unknown opening': removePart(house, { kind: 'opening', id: 'o999', floor: 0 }),
    'remove unknown stairs': removePart(house, { kind: 'stairs', id: 's999', floor: 0 }),
    'remove an unknown kind': removePart(house, { kind: 'end', id: walls[0].id, floor: 0 }),
    'current roof': setRoof(house, 'hip'),
    'unknown roof': setRoof(house, 'dome'),
  };
  for (const [name, result] of Object.entries(same)) assert.ok(result === house, name);
  const full = addOpening(addWall(createHouse(), 0, p(0, 0), p(5, 0)), 0, 'door', 'w1', 2);
  assert.equal(addOpening(full, 0, 'door', 'w1', 2), full);
});
test('a wall drawn over an angled wall changes nothing, even beside a tight door', () => {
  const wall = addWall(createHouse(), 0, p(0, 0), p(7, 3));
  const house = addOpening(wall, 0, 'door', 'w1', 99);
  assert.equal(house.floors[0].openings.length, 1);
  assert.equal(addWall(house, 0, p(7, 3), p(0, 0)), house);
});
test('ids come from one count across the house', () => {
  let house = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  house = addOpening(house, 0, 'door', 'w1', 5);
  house = addStairs(house, p(0, 0));
  house = addWall(house, 1, p(0, 0), p(10, 0));
  assert.deepEqual(
    [house.floors[0].walls[0].id, house.floors[0].openings[0].id, house.stairs[0].id, house.floors[1].walls[0].id, house.nextId],
    ['w1', 'o2', 's3', 'w4', 5],
  );
});
test('points passed in are copied', () => {
  const a = p(0, 0), b = p(10, 0), at = p(4, 4);
  const house = addStairs(addWall(createHouse(), 0, a, b), at);
  const before = structuredClone(house);
  for (const point of [a, b, at]) point.x = 99;
  assert.deepEqual(house, before);
  const example = exampleHouse();
  example.floors[0].walls[0].a.x = 99;
  assert.notDeepEqual(exampleHouse(), example);
});

test('dragging one half of a divided outside wall moves the whole side', () => {
  for (const half of [[p(20, 0), p(20, 12)], [p(20, 12), p(20, 24)]]) {
    const house = freeze(divided());
    const moved = moveWall(house, 0, between(house, ...half).id, 4, 0);
    assert.deepEqual(findOutlines(moved.floors[0].walls).map((o) => o.length), [4]);
    assert.deepEqual(areas(moved), [288, 288]);
    assert.ok(between(moved, p(0, 12), p(24, 12)));
  }
});
test('dragging a wall onto another merges them', () => {
  const house = divided();
  assert.deepEqual(areas(moveWall(house, 0, divider(house).id, 0, -12)), [480]);
});
test('openings move with a wall that moves', () => {
  let house = divided();
  house = addOpening(house, 0, 'window', between(house, p(20, 0), p(20, 12)).id, 4);
  const [before] = openingPoints(house);
  const moved = moveWall(house, 0, between(house, p(20, 12), p(20, 24)).id, 3, 0);
  assert.deepEqual(openingPoints(moved), [p(before.x + 3, before.z)]);
});
test('openings on a stretched wall stay where they are in the plan', () => {
  // Stretch the top wall from each end in turn, with the door 4 ft from the left.
  let house = room();
  const top = between(house, p(0, 0), p(10, 0));
  house = addOpening(house, 0, 'door', top.id, 4);
  const at = (from, to, dx) => openingPoints(moveWall(house, 0, between(house, from, to).id, dx, 0));
  assert.deepEqual(at(p(10, 0), p(10, 12), 3), [p(4, 0)]);
  assert.deepEqual(at(p(0, 0), p(0, 12), -3), [p(4, 0)]);
  assert.deepEqual(at(p(0, 0), p(0, 12), 3), [p(5, 0)]);
  assert.deepEqual(at(p(10, 0), p(10, 12), -6.5), []);
});
test('a door keeps its place when the divider beside it is dragged past', () => {
  const house = divided();
  const doorAt = (z) => {
    const wall = between(house, p(20, 0), p(20, 12));
    return addOpening(house, 0, 'door', wall.id, Math.abs(wall.a.z - z));
  };
  const drag = (from, dz) => openingPoints(moveWall(from, 0, divider(from).id, 0, dz));
  assert.deepEqual(drag(doorAt(8), -8), [p(20, 8)]);
  assert.deepEqual(drag(doorAt(8), -3), [p(20, 7)]);
  assert.deepEqual(drag(doorAt(8), 3), [p(20, 8)]);
});
test('an opening never crosses a divider to find space', () => {
  // The small rooms shrink to 4 ft wide, too narrow for their windows at x = 28.
  const example = exampleHouse();
  const narrow = openingPoints(moveWall(example, 0, between(example, p(36, 0), p(36, 12)).id, -12, 0));
  const livingRoom = (points) => points.filter((o) => o.x < 20 && [0, 24].includes(o.z));
  assert.deepEqual(livingRoom(narrow), livingRoom(openingPoints(example)));
  assert.ok(!narrow.some((o) => o.x > 20 && o.x < 24));

  let house = addRoom(room(), 0, p(10, 0), p(20, 12));
  house = addOpening(house, 0, 'door', between(house, p(0, 0), p(10, 0)).id, 2);
  const left = between(house, p(0, 0), p(0, 12)).id;
  assert.deepEqual(openingPoints(moveWall(house, 0, left, 5, 0)), [p(7, 0)]);
  // 7 ft leaves too little room; 12 ft takes the wall past the divider.
  for (const dx of [7, 12]) assert.deepEqual(openingPoints(moveWall(house, 0, left, dx, 0)), [], `${dx} ft`);
  assert.deepEqual(openingPoints(moveWallEnd(house, 0, p(0, 0), p(7, 0))), []);
  assert.deepEqual(openingPoints(moveWallEnd(house, 0, p(0, 0), p(12, 0))), []);
});
test('a divider that passes a door hands it to the next piece; one that stops short does not', () => {
  let house = addRoom(room(), 0, p(10, 0), p(20, 12));
  house = addOpening(house, 0, 'door', between(house, p(0, 0), p(10, 0)).id, 2.5);
  const middle = between(house, p(10, 0), p(10, 12)).id;
  assert.deepEqual(openingPoints(moveWall(house, 0, middle, -8, 0)), [p(4, 0)]);
  assert.deepEqual(openingPoints(moveWallEnd(house, 0, p(10, 0), p(2, 0))), [p(4, 0)]);
  assert.deepEqual(openingPoints(moveWall(house, 0, middle, -7, 0)), []);
  assert.deepEqual(openingPoints(moveWallEnd(house, 0, p(10, 0), p(3, 0))), []);
});
test('an opening that still fits keeps its place over one that must slide', () => {
  let house = addWall(createHouse(), 0, p(0, 0), p(14, 0));
  house = addWall(house, 0, p(0, 0), p(0, 10));
  const wall = between(house, p(0, 0), p(14, 0)).id;
  house = addOpening(addOpening(house, 0, 'door', wall, 2), 0, 'door', wall, 6);
  const moved = moveWallEnd(house, 0, p(0, 0), p(3, 0));
  // The first door would need 5 ft, which the second one covers.
  assert.deepEqual(openingPoints(moved).map((o) => o.x), [9, 6]);
});

test('moving a wall end onto another joins them', () => {
  let house = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  house = addWall(house, 0, p(10, 0), p(10, 10));
  house = addWall(house, 0, p(10, 10), p(1, 1));
  const closed = moveWallEnd(freeze(house), 0, p(1, 1), p(0, 0));
  assert.deepEqual(areas(closed), [50]);
  assert.equal(closed.floors[0].walls.length, 3);
});
test('a wall end is not moved when that leaves a wall under 0.5 ft', () => {
  const house = room();
  assert.equal(moveWallEnd(house, 0, p(10, 0), p(0.4, 0)), house);
  assert.equal(moveWallEnd(house, 0, p(10, 0), p(0, 0)), house);
  assert.notEqual(moveWallEnd(house, 0, p(10, 0), p(0.5, 0)), house);
});
test('an opening on a turned wall stays near its old place', () => {
  let house = addWall(createHouse(), 0, p(0, 0), p(20, 0));
  house = addOpening(house, 0, 'door', 'w1', 10);
  const [at] = openingPoints(moveWallEnd(house, 0, p(20, 0), p(20, 20)));
  assert.ok(Math.hypot(at.x - 5, at.z - 5) < 1e-5);
});

test('openings slide into free space, change walls and flip', () => {
  let house = room();
  const [top, right] = house.floors[0].walls;
  house = addOpening(addOpening(house, 0, 'door', top.id, 2), 0, 'door', top.id, 2);
  assert.deepEqual(house.floors[0].openings.map((o) => [o.offset, o.flip]), [[2, false], [5, false]]);
  const { id } = house.floors[0].openings[0];
  const moved = moveOpening(freeze(house), 0, id, right.id, 6);
  assert.deepEqual(moved.floors[0].openings[0], { id, wallId: right.id, type: 'door', offset: 6, flip: false });
  const flipped = flipDoor(moved, 0, id);
  assert.equal(flipped.floors[0].openings[0].flip, true);
  assert.equal(flipDoor(flipped, 0, id).floors[0].openings[0].flip, false);
});
test('a door keeps its swing side on the plan when it moves to a wall drawn the other way', () => {
  // The outer walls of one room, drawn in opposite directions, and a wall across.
  let house = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  house = addWall(house, 0, p(10, 12), p(0, 12));
  house = addWall(house, 0, p(20, 0), p(20, 12));
  const [there, back, across] = house.floors[0].walls;
  house = addOpening(house, 0, 'door', there.id, 4);
  const swing = ({ floors: [{ walls, openings: [door] }] }) => {
    const { hinge, open, latch } = doorSwing(walls.find((wall) => wall.id === door.wallId), door);
    return { opens: p(open.x - hinge.x, open.z - hinge.z), closes: p(latch.x - hinge.x, latch.z - hinge.z) };
  };
  for (const start of [house, flipDoor(house, 0, house.floors[0].openings[0].id)]) {
    const { id } = start.floors[0].openings[0];
    const moved = moveOpening(freeze(start), 0, id, back.id, 5);
    assert.equal(moved.floors[0].openings[0].wallId, back.id);
    assert.deepEqual(swing(moved), swing(start));
    assert.deepEqual(swing(moveOpening(moved, 0, id, there.id, 4)), swing(start));
    assert.equal(moveOpening(start, 0, id, across.id, 5).floors[0].openings[0].flip, start.floors[0].openings[0].flip);
  }
});
test('stairs sit on the grid and move', () => {
  const house = addStairs(createHouse(), p(5.2, -0.1));
  assert.deepEqual(house.stairs, [{ floor: 0, id: 's1', x: 5, z: 0, turn: 0 }]);
  const moved = moveStairs(rotateStairs(house, 's1'), 's1', p(7.3, 2));
  assert.deepEqual(moved.stairs, [{ floor: 0, id: 's1', x: 7.5, z: 2, turn: 1 }]);
});
test('removing parts leaves the rest', () => {
  const house = freeze(addStairs(divided(), p(5, 5)));
  const merged = removePart(house, { kind: 'wall', id: divider(house).id, floor: 0 });
  assert.equal(merged.floors[0].walls.length, 4);
  assert.deepEqual(removePart(house, { kind: 'stairs', id: house.stairs[0].id, floor: 0 }).stairs, []);
  const example = exampleHouse();
  const [first, ...rest] = example.floors[0].openings;
  assert.deepEqual(removePart(example, { kind: 'opening', id: first.id, floor: 0 }).floors[0].openings, rest);
});
test('outside walls are copied only onto an empty Floor 2, from closed walls', () => {
  const open = addWall(addFloor(createHouse()), 0, p(0, 0), p(10, 0));
  assert.equal(copyOutsideWalls(open), open);
  const started = addWall(exampleHouse(), 1, p(0, 0), p(10, 0));
  assert.equal(copyOutsideWalls(started), started);
  const copied = copyOutsideWalls(freeze(exampleHouse()));
  assert.deepEqual(areas(copied, 1), [36 * 24]);
});
test('nothing is drawn or moved further out than a house file holds', () => {
  const { reach } = LIMITS;
  const edge = addRoom(addFloor(createHouse()), 0, p(reach - 10, 0), p(reach, 12));
  assert.equal(edge.floors[0].walls.length, 4);
  const right = between(edge, p(reach, 0), p(reach, 12)).id;
  const stairs = addStairs(edge, p(reach, -reach));
  assert.equal(stairs.stairs.length, 1);
  for (const [name, house, edit] of [
    ['wall', edge, (h) => addWall(h, 0, p(0, 0), p(0, reach + 0.5))],
    ['room', edge, (h) => addRoom(h, 1, p(-reach - 1, 0), p(0, 9))],
    ['moved wall', edge, (h) => moveWall(h, 0, right, 0.5, 0)],
    ['moved end', edge, (h) => moveWallEnd(h, 0, p(reach, 0), p(reach, -reach - 1))],
    ['stairs', edge, (h) => addStairs(h, p(0, reach + 1))],
    ['moved stairs', stairs, (h) => moveStairs(h, h.stairs[0].id, p(reach + 1, 0))],
    ['not a number', edge, (h) => addWall(h, 0, p(0, 0), p(NaN, 5))],
    ['not a number, stairs', edge, (h) => addStairs(h, p(NaN, 5))],
  ]) assert.equal(edit(house), house, name);
});
test('a floor holds no more walls, openings or stairs than a house file', () => {
  const fill = (count, part) => Array.from({ length: count }, (_, i) => part(i));
  // Separate walls, 10 ft long and 2 ft apart.
  const wall = (i) => {
    const [x, z] = [(i % 40) * 20 - 400, Math.floor(i / 40) * 2];
    return { id: `w${i + 1}`, a: p(x, z), b: p(x + 10, z) };
  };
  const openings = (count) => fill(count, (i) => ({ id: `o${i + 3001}`, wallId: `w${(i >> 1) + 1}`, type: 'door', offset: i % 2 ? 8 : 2, flip: false }));
  const house = (walls, doors) => ({ ...createHouse(), nextId: 9000, floors: [{ walls: fill(walls, wall), openings: openings(doors) }, { walls: [], openings: [] }] });

  const walls = house(LIMITS.walls - 1, 0);
  const full = addWall(walls, 0, p(0, -20), p(10, -20));
  assert.equal(full.floors[0].walls.length, LIMITS.walls);
  assert.equal(addWall(full, 0, p(0, -30), p(10, -30)), full);

  const doors = house(1100, LIMITS.openings - 1);
  const last = addOpening(doors, 0, 'door', 'w1050', 5);
  assert.equal(last.floors[0].openings.length, LIMITS.openings);
  assert.equal(addOpening(last, 0, 'door', 'w1060', 5), last);

  const flights = { ...addFloor(createHouse()), nextId: 900, stairs: fill(LIMITS.stairs - 1, (i) => ({ floor: 0, id: `s${i + 1}`, x: i, z: 0, turn: 0 })) };
  const most = addStairs(flights, p(0, 5));
  assert.equal(most.stairs.length, LIMITS.stairs);
  assert.equal(addStairs(most, p(0, 9)), most);
});
test('a wall with no length is refused', () => {
  const house = room();
  for (const at of [p(5, 5), p(0, 0), p(5, 0)]) assert.equal(addWall(house, 0, at, { ...at }), house);
  assert.equal(addRoom(house, 0, p(5, 5), p(5, 5)), house);
});
test('the roof choice is stored', () => {
  for (const roof of ['flat', 'gable', 'hip']) assert.equal(setRoof(createHouse(), roof).roof, roof);
});

test('the example has three rooms, three doors and a window in each room', () => {
  const house = exampleHouse();
  assert.deepEqual(areas(house), [192, 192, 480]);
  const { walls, openings } = house.floors[0];
  const points = openingPoints(house);
  const at = (type) => points.filter((_, i) => openings[i].type === type);
  assert.equal(at('door').length, 3);
  assert.ok(at('door').some((d) => d.z === 24 && d.x < 20));
  assert.ok(at('door').some((d) => d.x === 20 && d.z < 12) && at('door').some((d) => d.x === 20 && d.z > 12));
  const windows = at('window');
  assert.ok(windows.every((w) => [0, 36].includes(w.x) || [0, 24].includes(w.z)));
  assert.ok(windows.some((w) => w.x < 20));
  assert.ok(windows.some((w) => w.x > 20 && w.z < 12));
  assert.ok(windows.some((w) => w.x > 20 && w.z > 12));
  assert.equal(walls.length, 10);
});

// Fails if an opening slid across a junction that didn't pass its old centre, when
// some wall ends moved by `by`. A junction is recognised by a wall that still ends there.
function assertNoneCrossed(before, after, by) {
  const ends = (walls) => walls.flatMap(({ id, a, b }) => [{ id, at: a }, { id, at: b }]);
  const endsAfter = ends(after.walls);
  const centreOf = ({ walls }, o) => pointOnWall(walls.find((w) => w.id === o.wallId), o.offset);
  const near = (m, n) => Math.hypot(m.x - n.x, m.z - n.z) < 1e-4;
  for (const opening of after.openings) {
    const old = before.openings.find((o) => o.id === opening.id);
    const [from, to] = [centreOf(before, old), centreOf(after, opening)];
    const slid = Math.hypot(to.x - from.x, to.z - from.z);
    if (slid < 1e-4 || near(to, p(from.x + by.x, from.z + by.z))) continue;
    // How far a point lies along the slide, or null when it is off that line.
    const along = (q) => {
      const [x, z, ux, uz] = [q.x - from.x, q.z - from.z, (to.x - from.x) / slid, (to.z - from.z) / slid];
      return Math.abs(x * uz - z * ux) < 1e-4 ? x * ux + z * uz : null;
    };
    for (const { id, at } of ends(before.walls)) {
      for (const now of [at, p(at.x + by.x, at.z + by.z)]) {
        const [was, is] = [along(at), along(now)];
        if (was === null || is === null || was <= 0 || is <= 1e-4 || is >= slid - 1e-4) continue;
        assert.ok(!endsAfter.some((end) => end.id === id && near(end.at, now)), `${opening.id} crossed a junction`);
      }
    }
  }
}
test('random moves never push an opening across a junction that did not pass it', () => {
  let seed = 5;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let run = 0; run < 600; run += 1) {
    let house = addRoom(createHouse(), 0, p(0, 0), p(30, 24));
    for (const x of [6, 13, 21]) if (random() < 0.7) house = addWall(house, 0, p(x, 0), p(x, 24));
    if (random() < 0.7) house = addWall(house, 0, p(0, 11), p(30, 11));
    for (let i = 0; i < 12; i += 1) house = addOpening(house, 0, pick(['door', 'window']), pick(house.floors[0].walls).id, random() * 15);
    const [before] = house.floors;
    const wall = pick(before.walls);
    const shift = Math.round(random() * 80 - 40) / 2;
    const alongX = wall.a.z === wall.b.z;
    const across = alongX ? p(0, shift) : p(shift, 0);
    const lengthways = alongX ? p(shift, 0) : p(0, shift);
    assertNoneCrossed(before, moveWall(house, 0, wall.id, across.x, across.z).floors[0], across);
    for (const by of [across, lengthways]) {
      const moved = moveWallEnd(house, 0, wall.a, p(wall.a.x + by.x, wall.a.z + by.z));
      assertNoneCrossed(before, moved.floors[0], by);
    }
  }
});

test('long runs of random edits keep a tidy house and never change their input', () => {
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const point = () => p(Math.round(random() * 60) / 2, Math.round(random() * 60) / 2);
  const shift = () => Math.round(random() * 24 - 12) / 2;
  for (let run = 0; run < 40; run += 1) {
    let house = freeze(run % 2 ? exampleHouse() : addFloor(createHouse()));
    for (let step = 0; step < 30; step += 1) {
      const floor = random() < 0.8 ? 0 : 1;
      const { walls, openings } = house.floors[floor];
      const wall = pick(walls)?.id, opening = pick(openings)?.id, stairs = pick(house.stairs)?.id;
      const type = pick(['door', 'window']);
      house = freeze(pick([
        () => addWall(house, floor, point(), point()),
        () => addRoom(house, floor, point(), point()),
        () => addOpening(house, floor, type, wall, random() * 15),
        () => addOpening(house, floor, type, wall, random() * 15),
        () => moveOpening(house, floor, opening, wall, random() * 15),
        () => flipDoor(house, floor, opening),
        () => addStairs(house, point()),
        () => moveStairs(house, stairs, point()),
        () => moveWall(house, floor, wall, shift(), shift()),
        () => moveWall(house, floor, wall, shift(), 0),
        () => moveWallEnd(house, floor, pick(walls)?.a ?? point(), point()),
        () => removePart(house, { kind: pick(['wall', 'opening', 'stairs']), id: pick([wall, opening, stairs]), floor }),
        () => copyOutsideWalls(house),
      ])());
      const redrawn = pick(house.floors[floor].walls);
      if (redrawn) {
        assert.ok(wallLength(redrawn) < 0.5 || addWall(house, floor, redrawn.b, redrawn.a) === house);
        assert.equal(moveWall(house, floor, redrawn.id, 0, 0), house);
        assert.equal(moveWallEnd(house, floor, redrawn.a, redrawn.a), house);
      }
      const ids = [...house.floors.flatMap((f) => [...f.walls, ...f.openings]), ...house.stairs].map((part) => part.id);
      assert.equal(new Set(ids).size, ids.length);
      assert.ok(ids.every((id) => Number(id.slice(1)) < house.nextId));
      for (const data of house.floors) {
        assert.deepEqual(connectFloor(data, house.nextId), { floor: data, nextId: house.nextId });
        for (const o of data.openings) {
          const slot = findOpeningSlot(data, o.wallId, o.type, o.offset, o.id);
          assert.ok(Math.abs(slot - o.offset) < 1e-9);
          assert.ok(o.offset < wallLength(data.walls.find((w) => w.id === o.wallId)));
        }
      }
    }
  }
});

test('two flights never share a place and turn', () => {
  const house = freeze(addStairs(addStairs(createHouse(), p(5, 5)), p(9, 5)));
  const [first, second] = house.stairs;
  assert.equal(addStairs(house, p(5.2, 4.9)), house);
  assert.equal(moveStairs(house, second.id, p(5, 5)), house);
  // Turned, a flight may share the place, and turning it on skips a turn that is taken.
  const crossed = moveStairs(rotateStairs(house, second.id), second.id, p(5, 5));
  assert.deepEqual(crossed.stairs.map(({ x, z, turn }) => [x, z, turn]), [[5, 5, 0], [5, 5, 1]]);
  assert.equal(rotateStairs(crossed, first.id).stairs[0].turn, 2);
  // With every turn taken there is nothing to turn to.
  const full = { ...house, stairs: [0, 1, 2, 3].map((turn) => ({ id: `s${turn + 1}`, x: 0, z: 0, turn })) };
  assert.equal(rotateStairs(full, 's2'), full);
});

test('two houses are compared floor by floor, whoever made them', () => {
  const house = copyOutsideWalls(exampleHouse());
  const none = { floors: [false, false], roof: false };
  assert.deepEqual(changedParts(house, house), none);
  assert.deepEqual(changedParts(house, JSON.parse(JSON.stringify(house))), none);
  assert.deepEqual(changedParts(house, addWall(house, 1, p(5, 5), p(9, 5))), { ...none, floors: [false, true] });
  assert.deepEqual(changedParts(house, addWall(house, 0, p(5, 5), p(9, 5))), { ...none, floors: [true, false] });
  // Stairs belong to Floor 1.
  assert.deepEqual(changedParts(house, addStairs(house, p(5, 5))), { ...none, floors: [true, false] });
  assert.deepEqual(changedParts(house, setRoof(house, 'hip')), { ...none, roof: true });
});
