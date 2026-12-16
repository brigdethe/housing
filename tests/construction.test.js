import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3 } from 'three';
import { createHouse, elevations, step, UPHILL } from '../src/house.js';
import {
  addFloor, addRoom, addStairs, addWall, copyOutsideWalls, duplicateFloor, moveStairs, rotateStairs, setConstruction, setRoof,
} from '../src/edits.js';
import { collisions, newCollision } from '../src/geometry.js';
import { buildHouse, disposeModel } from '../src/model/building.js';
import { stairMetrics } from '../src/stairs.js';
import { parseHouse, serializeHouse } from '../src/storage.js';
import { close, firstHit, p, top } from './model-helpers.js';

const room = addRoom(createHouse(), 0, p(-16, -14), p(16, 14));
const house = copyOutsideWalls(addStairs(room, p(0, 0)));
const stack = duplicateFloor(addStairs(house, p(0, 0), 1), 2);
const sizes = { wallHeight: 11.5, wallThickness: 0.875 };

test('floor settings validate, copy and persist', () => {
  const changed = setConstruction(room, 0, sizes);
  for (const copy of [copyOutsideWalls, duplicateFloor]) {
    const next = copy(addFloor(changed), 1);
    assert.equal(next.floors[1].wallThickness, sizes.wallThickness);
    assert.equal(next.floors[1].wallHeight, sizes.wallHeight);
    assert.deepEqual(parseHouse(serializeHouse(next)), next);
  }
  for (const invalid of [{ wallHeight: 7 }, { wallThickness: 1.01 }, { wallHeight: '11' }, { wallThickness: null }]) {
    assert.equal(setConstruction(room, 0, invalid), room);
    assert.throws(() => parseHouse(JSON.stringify({ ...room, floors: [{ ...room.floors[0], ...invalid }] })));
  }
});

test('changing thickness checks both sides of a stair hole even with cached wall geometry', () => {
  for (const level of [0, 1]) {
    const snug = addWall(house, level, p(1.9, -5), p(1.9, 5));
    const before = collisions(snug);
    assert.equal(before.length, 0);
    assert.ok(newCollision(before, collisions(setConstruction(snug, level, sizes))));
  }
});

test('edits move reused floors, roofs and stair landings to cumulative elevations', () => {
  const previous = buildHouse(stack);
  const changed = setRoof(setConstruction(stack, 0, sizes), 'flat');
  const model = buildHouse(changed, { previous });
  assert.deepEqual(elevations(changed), [0, 12.5, 22.5, 32.5]);
  close(top(model.getObjectByName('Stairs')), 12.5);
  close(top(model.getObjectByName('Stairs 2')), 22.5);
  close(top(model.getObjectByName('Floor 3')), 31.5);
  close(top(model.getObjectByName('Roof')), 32);
  close(new Box3().setFromObject(model.getObjectByName('Floor 1')).max.x, 16 + sizes.wallThickness / 2);
  disposeModel(previous);
  disposeModel(model);
});

test('clearance follows slab holes, roof pitches, and low or intersecting flights', () => {
  const gap = (h) => stairMetrics(h, h.stairs[0]).headroom;
  assert.equal(gap(house), Infinity);
  assert.equal(gap(duplicateFloor(addFloor(house), 2)), 9);
  assert.equal(gap(setRoof(house, 'flat')), 9);
  for (const style of ['gable', 'hip']) close(gap(setRoof(house, style)), 13);
  const sideways = rotateStairs(stack, stack.stairs[1].id);
  const shifted = moveStairs(sideways, stack.stairs[1].id, p(2, 0));
  assert.equal(stairMetrics(shifted, shifted.stairs[0]).low, true);
  const reversed = rotateStairs(sideways, stack.stairs[1].id);
  close(gap(reversed), 0);
  assert.ok(newCollision(collisions(sideways), collisions(reversed)));
});

test('every tread center matches actual stacked geometry through four turns', () => {
  let current = setConstruction(stack, 0, sizes);
  for (const direction of UPHILL) {
    const model = buildHouse(current);
    const { count, tread, run, centers, riser } = stairMetrics(current, current.stairs[0]);
    assert.equal(count, 20);
    assert.equal(run, 12.5);
    for (let i = 0; i < count; i++) {
      const { x, z } = step(current.stairs[0], direction, (i + 0.5) * tread - run / 2, 0);
      const at = (part, y, dy) => firstHit(model.getObjectByName(part), [x, y, z], [0, dy, 0]).point.y;
      const height = at('Stairs', 30, -1);
      close(height, (i + 1) * riser);
      close(at('Stairs 2', 0, 1) - height, centers[i]);
      assert.ok(centers[i] > 6);
    }
    disposeModel(model);
    for (const s of current.stairs) current = rotateStairs(current, s.id);
  }
});
