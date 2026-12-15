import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHouse } from '../src/house.js';
import {
  addFloor, addRoom, addStairs, copyOutsideWalls, duplicateFloor, flipDoor, moveStairs, removeTopFloor, setRoof,
} from '../src/edits.js';
import { exampleHouse } from '../src/example.js';
import { buildHouse, disposeModel } from '../src/model/building.js';
import { buildRoof } from '../src/model/roof.js';
import { parseHouse, serializeHouse, createAutosave, HouseFileError } from '../src/storage.js';
import { bottom, firstHit, p, top } from './model-helpers.js';

const room = () => addRoom(createHouse(), 0, p(0, 0), p(20, 20));
const tower = (count) => {
  let house = room();
  for (let i = 1; i < count; i++) house = duplicateFloor(addFloor(house), i);
  return house;
};

test('a blank house starts on the only floor and cannot lose it', () => {
  const house = createHouse();
  assert.equal(house.floors.length, 1);
  assert.equal(removeTopFloor(house), house);
});

test('duplicate remaps all wall references and copies no stairs, outline omits dividers', () => {
  const base = addStairs(exampleHouse(), p(10, 10));
  const copied = duplicateFloor(base, 1);
  const [first, second] = copied.floors;
  assert.equal(second.openings.length, first.openings.length);
  assert.equal(second.walls.length, first.walls.length);
  assert.ok(second.openings.every((o) => second.walls.some((w) => w.id === o.wallId)));
  assert.equal(copied.stairs.length, 1);
  assert.equal(duplicateFloor(copied, 1), copied);
  const flipped = flipDoor(copied, 1, second.openings[0].id);
  assert.equal(flipped.floors[0], first);
  assert.notEqual(flipped.floors[1].openings[0].flip, first.openings[0].flip);
  const outline = copyOutsideWalls(addFloor(flipped), 2);
  assert.equal(outline.floors[2].walls.length, 4);
  assert.deepEqual(outline.floors[2].openings, []);
  assert.deepEqual(parseHouse(serializeHouse(outline)), outline);
});

test('towers save and reopen with independent IDs, floor heights and roof levels', () => {
  for (const count of [1, 2, 5, 20, 100]) {
    const house = setRoof(tower(count), 'flat');
    assert.deepEqual(parseHouse(serializeHouse(house)), house);
    const model = buildHouse(house);
    assert.equal(top(model.getObjectByName('Roof')), count * 10 - 0.5);
    assert.equal(top(model.getObjectByName('Floor ' + count)), count * 10 - 1);
    disposeModel(model);
  }
});

test('stepped roofs cap every exposed ceiling, skipping blank levels', () => {
  let house = room();
  house = addRoom(addFloor(house), 1, p(0, 0), p(15, 15));
  house = addRoom(addFloor(house), 2, p(0, 0), p(10, 10));
  const roof = buildRoof(setRoof(addFloor(house), 'gable'));
  const height = (x) => firstHit(roof, [x, 50, 5], [0, -1, 0]).point.y;
  assert.equal(height(18), 9.5);
  assert.equal(height(13), 19.5);
  assert.ok(height(5) > 29.5);
});

test('moving a flight replaces its destination slab and releases only stale geometry', () => {
  const house = addStairs(tower(5), p(5, 10), 2);
  const previous = buildHouse(house);
  const flight = previous.getObjectByName('Stairs 3');
  assert.equal(bottom(flight), 20);
  assert.equal(top(flight), 30);
  const groups = house.floors.map((_, i) => previous.getObjectByName('Floor ' + (i + 1)));
  const solid = (group, x) => Boolean(firstHit(group, [x, 55, 10], [0, -1, 0]));
  assert.deepEqual(groups.map((g) => solid(g, 5)), [true, true, true, false, true]);
  const freed = [];
  groups.forEach((g, i) => g.children[0].geometry.addEventListener('dispose', () => freed.push(i)));
  const next = buildHouse(moveStairs(house, house.stairs[0].id, p(14, 10)), { previous });
  disposeModel(previous);
  assert.deepEqual(freed, [3]);
  for (const i of [0, 1, 2, 4]) assert.equal(next.getObjectByName(groups[i].name), groups[i]);
  const slab = next.getObjectByName('Floor 4');
  assert.ok(solid(slab, 5) && !solid(slab, 14));
  disposeModel(next);
  assert.equal(freed.length, 5);
});

test('v1 files and autosaves upgrade identically and v2 rejects disconnected stairs', () => {
  const house = addStairs(duplicateFloor(exampleHouse(), 1), p(8, 9));
  const old = serializeHouse({ ...house, version: 1, stairs: house.stairs.map(({ floor, ...s }) => s) });
  assert.deepEqual(parseHouse(old), house);
  assert.deepEqual(createAutosave({ getItem: () => old }).load().house, house);
  for (const floor of [undefined, -1, 0.5, 1, '0']) {
    const stairs = [{ ...house.stairs[0], floor }];
    assert.throws(() => parseHouse(serializeHouse({ ...house, stairs })), HouseFileError);
  }
});
