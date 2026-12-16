import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addFloor, addRoom, addStairs, addWall, copyOutsideWalls, duplicateFloor, moveWall, removePart, rotateStairs,
} from '../src/edits.js';
import { createHouse } from '../src/house.js';
import { checkSupport, newProblem } from '../src/support.js';

const p = (x, z) => ({ x, z });
const blank = addFloor(createHouse());
const lower = addRoom(blank, 0, p(0, 0), p(20, 20));
const pair = copyOutsideWalls(lower);
const issue = (before, after) => newProblem(checkSupport(before), checkSupport(after));

test('empty levels cannot support Floor 3, even under a copied footprint', () => {
  const empty = addFloor(lower);
  assert.ok(checkSupport(empty).every((level) => !level.invalid));
  assert.equal(issue(empty, addRoom(empty, 2, p(2, 2), p(10, 10))).floor, 2);
  const floating = addRoom(addFloor(blank), 1, p(0, 0), p(20, 20));
  assert.equal(issue(floating, duplicateFloor(floating, 2)).floor, 2);
  const repaired = addRoom(floating, 0, p(0, 0), p(20, 20));
  assert.equal(issue(floating, repaired), undefined);
  assert.equal(issue(repaired, duplicateFloor(repaired, 2)), undefined);
});

test('coincident and inset rooms fit, overhanging walls and areas are clipped', () => {
  assert.equal(issue(lower, pair), undefined);
  assert.equal(issue(lower, addRoom(lower, 1, p(1, 1), p(19, 19))), undefined);
  const over = issue(lower, addRoom(lower, 1, p(10, 4), p(23, 10)));
  assert.equal(over.lines.length, 3);
  assert.deepEqual(over.areas, [[[[20, 4], [23, 4], [23, 10], [20, 10], [20, 4]]]]);
});

test('a wall with both ends supported cannot bridge a narrow gap or a concavity', () => {
  const wings = addRoom(lower, 0, p(20.5, 0), p(40, 20));
  for (const house of [wings, addRoom(wings, 0, p(20, 0), p(20.5, 4))]) {
    const result = issue(house, addWall(house, 1, p(4, 10), p(36, 10)));
    assert.deepEqual(result.lines, [[p(20, 10), p(20.5, 10)]]);
  }
});

test('a diagonal boundary counts as support only along its actual extent', () => {
  let triangle = addWall(blank, 0, p(0, 0), p(12, 8));
  triangle = addWall(triangle, 0, p(12, 8), p(0, 8));
  triangle = addWall(triangle, 0, p(0, 8), p(0, 0));
  assert.equal(issue(triangle, addWall(triangle, 1, p(3, 2), p(12, 8))), undefined);
  assert.ok(issue(triangle, addWall(triangle, 1, p(-3, -2), p(15, 10))));
  assert.ok(issue(triangle, addWall(triangle, 1, p(1, 1), p(10, 2))));
});

test('unchanged upper floors still depend on the moved or removed lower edge', () => {
  const id = pair.floors[0].walls[0].id;
  const old = checkSupport(pair);
  for (const changed of [moveWall(pair, 0, id, 0, 3), removePart(pair, { floor: 0, kind: 'wall', id })]) {
    assert.equal(newProblem(old, checkSupport(changed, old)).floor, 1);
  }
  assert.equal(issue(pair, moveWall(pair, 0, id, 0, -3)), undefined);
});

test('stairs check the full run and width even when the center fits', () => {
  const stacked = addStairs(addStairs(pair, p(3, 10)), p(3, 10), 1);
  assert.equal(issue(pair, stacked), undefined);
  assert.equal(issue(stacked, rotateStairs(stacked, stacked.stairs[1].id)).floor, 1);
  assert.equal(issue(lower, addStairs(lower, p(1, 10), 1)).floor, 1);
});

test('legacy unsupported lines may shrink or disappear but cannot shift sideways', () => {
  const legacy = addWall(blank, 1, p(0, 0), p(20, 0));
  assert.equal(issue(legacy, addRoom(legacy, 0, p(0, 0), p(10, 10))), undefined);
  assert.equal(issue(legacy, blank), undefined);
  assert.equal(issue(legacy, moveWall(legacy, 1, legacy.floors[1].walls[0].id, 0, 2)).floor, 1);
});
