import assert from 'node:assert/strict';
import test from 'node:test';
import { addFloor, addOpening, addRoom, addStairs, addWall, duplicateFloor, moveRoom, resizeRoom, resizeWall } from '../src/edits.js';
import { createHouse, wallLength } from '../src/house.js';
import { renameRoom, spaces } from '../src/spaces.js';
import { parseHouse, serializeHouse } from '../src/storage.js';

const p = (x, z) => ({ x, z });
const rooms = (house) => spaces(house.floors[0]);
const base = addRoom(createHouse(), 0, p(0, 0), p(20, 20));
const id = rooms(base)[0].id;
const named = renameRoom(base, 0, id, '<Play>');

test('names survive a side junction, copy, resize and save but not partition', () => {
  const joined = addWall(named, 0, p(20, 10), p(24, 10));
  const resized = resizeRoom(joined, 0, rooms(joined)[0].id, 22.125, 21.25);
  const copy = duplicateFloor(addFloor(resized), 1);
  const saved = parseHouse(serializeHouse(copy));
  assert.equal(spaces(saved.floors[1])[0].name, '<Play>');
  assert.equal(rooms(saved)[0].area, 22.125 * 21.25);
  assert.ok(saved.floors[0].walls.some((wall) => wallLength(wall) === Math.hypot(1.875, 0.625)));
  assert.ok(rooms(addWall(named, 0, p(0, 10), p(20, 10))).every((room) => !room.name));
  saved.floors[0].roomNames[0].name = 12;
  assert.throws(() => parseHouse(serializeHouse(saved)));
});

test('nested and vertex-touching shapes have disjoint areas', () => {
  const outer = addRoom(base, 0, p(-4, -4), p(0, 0));
  const middle = addRoom(outer, 0, p(4, 4), p(16, 16));
  assert.deepEqual(rooms(addRoom(middle, 0, p(5, 5), p(6, 6))).map((room) => room.area), [256, 143, 16, 1]);
});

test('dragging an outer room leaves nested walls, openings and stairs in place', () => {
  const outer = addRoom(createHouse(), 0, p(0, 0), p(40, 32));
  const nested = addRoom(outer, 0, p(10, 8), p(30, 24));
  const furnished = addStairs(addOpening(nested, 0, 'window', 'w5', 5), p(20, 16));
  const moved = moveRoom(furnished, 0, rooms(outer)[0].id, 1, 1);
  assert.deepEqual(rooms(moved)[0].box.origin, p(1, 1));
  assert.deepEqual(rooms(moved)[1], rooms(furnished)[1]);
  assert.deepEqual(moved.floors[0].openings, furnished.floors[0].openings);
  assert.deepEqual(moved.stairs, furnished.stairs);
});

test('shared room drag moves opening and stair and rejects a collapse', () => {
  const shared = addRoom(named, 0, p(20, 0), p(30, 20));
  const furnished = addStairs(addOpening(shared, 0, 'door', 'w1', 7), p(10, 10));
  const moved = moveRoom(furnished, 0, id, 2, 0);
  assert.equal(moved.stairs[0].x, 12);
  assert.equal(moved.floors[0].openings[0].offset, 7);
  assert.deepEqual(rooms(moved).map((r) => [r.area, r.name]), [[400, '<Play>'], [160, '']]);
  assert.equal(moveRoom(furnished, 0, id, 10, 0), furnished);
  assert.equal(resizeRoom(furnished, 0, id, 3, 20), furnished);
});

test('exact diagonal length preserves direction and rejects invalid input', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(-3, 4));
  const next = resizeWall(house, 0, 'w1', 6.25);
  assert.deepEqual(next.floors[0].walls[0].b, p(-3.75, 5));
  for (const n of [Infinity, NaN, -1, 0, 0.2, 2000]) assert.equal(resizeWall(house, 0, 'w1', n), house);
});
