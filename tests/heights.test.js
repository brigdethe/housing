import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addFloor, addOpening, addRoom, addWall, copyOutsideWalls, duplicateFloor, moveWall, removeTopFloor, setConstruction, setRoof, toggleBearing } from '../src/edits.js';
import { heightLimits, restoredHeights, setWallHeights, wallHeights } from '../src/heights.js';
import { createHouse } from '../src/house.js';
import { buildHouse } from '../src/model/building.js';
import { HouseFileError, parseHouse, serializeHouse } from '../src/storage.js';
import { isStraight } from '../src/walls.js';
import { close, firstHit, named, p, top } from './model-helpers.js';

// A 24 by 16 ft house with a divider at x = 10. Its one-storey wing is x 0 to 10.
const single = addRoom(createHouse(), 0, p(0, 0), p(24, 16));
const divided = addWall(single, 0, p(10, 0), p(10, 16));
const wallAt = (house, x, z, floor = 0) => house.floors[floor].walls.find(({ a, b }) => isStraight(p(x, z), a, b)).id;
const shown = (house, x, z, floor = 0) => wallHeights(house)[floor].get(wallAt(house, x, z, floor));
const lower = (house, x, z, height = 3.5, floor = 0) => setWallHeights(house, floor, [wallAt(house, x, z, floor)], height);

test('a wall takes its own height, in half feet, and Full forgets it', () => {
  const low = lower(divided, 10, 8, 3.6);
  assert.equal(shown(low, 10, 8), 3.5);
  assert.equal(shown(low, 24, 8), 9);
  const full = lower(low, 10, 8, 9);
  assert.ok(full.floors[0].walls.every((wall) => !('height' in wall)));
  assert.equal(lower(divided, 10, 8, 9), divided, 'no change is no step');
  assert.equal(shown(lower(divided, 10, 8, 0), 10, 8), 1);
  assert.equal(setWallHeights(divided, 0, [wallAt(divided, 10, 8)], NaN), divided);
});

test('only the top floor without a roof goes above its ceiling', () => {
  assert.equal(shown(lower(single, 24, 8, 30), 24, 8), 16);
  const tall = lower(single, 24, 8, 14);
  const roofed = setRoof(tall, 'flat');
  assert.equal(shown(roofed, 24, 8), 9);
  assert.match(heightLimits(roofed, 0, wallAt(roofed, 24, 8)).maxReason, /roof/i);
  assert.equal(shown(setRoof(roofed, 'none'), 24, 8), 14, 'the choice comes back');
  assert.equal(shown(addFloor(tall), 24, 8), 14, 'an empty floor is no floor');
  assert.equal(shown(copyOutsideWalls(addFloor(tall)), 24, 8), 9);
});

test('walls holding up a floor stay full, while dividers and a wing can be low', () => {
  const upper = addRoom(addFloor(divided), 1, p(10, 0), p(24, 16));
  for (const [x, z] of [[24, 8], [17, 0], [10, 8]]) {
    assert.equal(shown(lower(upper, x, z), x, z), 9);
    assert.match(heightLimits(upper, 0, wallAt(upper, x, z)).minReason, /Floor 2/);
  }
  assert.equal(shown(lower(upper, 0, 8), 0, 8), 3.5, 'the wing carries nothing');
  // Set back all round, the upper floor still rests on the rooms below it.
  const setBack = addRoom(addFloor(single), 1, p(4, 4), p(20, 12));
  assert.equal(shown(lower(setBack, 24, 8), 24, 8), 9);
  const covered = copyOutsideWalls(addFloor(divided));
  assert.equal(shown(lower(covered, 10, 8), 10, 8), 3.5);
  const bearing = toggleBearing(covered, 0, wallAt(covered, 10, 8));
  assert.equal(shown(lower(bearing, 10, 8), 10, 8), 9);
  // Drawing upstairs over a low wall raises it, and removing that floor lowers it again.
  const low = lower(single, 24, 8);
  const added = copyOutsideWalls(addFloor(low));
  assert.equal(shown(added, 24, 8), 9);
  assert.equal(shown(added, 24, 8, 1), 9, 'the copied shell is full');
  assert.equal(shown(removeTopFloor(added), 24, 8), 3.5);
  assert.match(restoredHeights(low, added), /Floor 2/);
  assert.equal(restoredHeights(low, low), null);
});

test('a wall keeps the top of its doors and windows', () => {
  for (const type of ['door', 'window']) {
    const house = addOpening(divided, 0, type, wallAt(divided, 10, 8), 8);
    assert.equal(shown(lower(house, 10, 8), 10, 8), 7);
    assert.match(heightLimits(house, 0, wallAt(house, 10, 8)).minReason, new RegExp(type));
  }
  const late = addOpening(lower(divided, 10, 8), 0, 'door', wallAt(divided, 10, 8), 8);
  assert.equal(shown(late, 10, 8), 7);
});

test('a roof needs full outside walls that are not all in one line', () => {
  const roofed = setRoof(single, 'gable');
  const porch = lower(lower(roofed, 24, 8), 12, 16);
  assert.equal(shown(porch, 24, 8), 3.5);
  assert.equal(shown(porch, 12, 16), 3.5);
  const ids = roofed.floors[0].walls.map(({ id }) => id);
  const all = setWallHeights(roofed, 0, ids, 3.5);
  const heights = [...wallHeights(all)[0].values()];
  assert.ok(heights.filter((height) => height === 9).length >= 2, `${heights}`);
  assert.equal(shown(lower(porch, 0, 8), 0, 8), 9);
  assert.match(heightLimits(porch, 0, wallAt(porch, 0, 8)).minReason, /roof/i);
  // A roof added over low walls rests on full ones.
  const open = setRoof(setWallHeights(single, 0, single.floors[0].walls.map(({ id }) => id), 3.5), 'flat');
  assert.ok([...wallHeights(open)[0].values()].every((height) => height === 9));
});

test('heights survive moving, splitting, joining, copying and files', () => {
  const low = lower(divided, 10, 8);
  assert.equal(shown(moveWall(low, 0, wallAt(low, 10, 8), 2, 0), 12, 8), 3.5);
  const split = addWall(low, 0, p(10, 8), p(24, 8));
  assert.deepEqual([shown(split, 10, 4), shown(split, 10, 12), shown(split, 16, 8)], [3.5, 3.5, 9]);
  // In one line, walls of different heights stay apart until they match.
  const line = addWall(lower(addWall(createHouse(), 0, p(0, 0), p(8, 0)), 4, 0), 0, p(8, 0), p(16, 0));
  assert.equal(line.floors[0].walls.length, 2);
  assert.equal(lower(line, 12, 0).floors[0].walls.length, 1);
  // A room drawn against a low wall shares it.
  assert.equal(shown(addRoom(lower(single, 24, 8), 0, p(24, 0), p(34, 16)), 24, 8), 3.5);
  assert.equal(shown(duplicateFloor(addFloor(low), 1), 10, 8, 1), 3.5);
  assert.deepEqual(parseHouse(serializeHouse(split)), split);
  assert.deepEqual(parseHouse(serializeHouse(line)), line);
  for (const height of [0.5, 16.5, '3', null]) {
    const bad = structuredClone(low);
    bad.floors[0].walls[0].height = height;
    assert.throws(() => parseHouse(JSON.stringify(bad)), HouseFileError);
  }
});

test('a chosen height stays when the ceiling changes, and Full follows it', () => {
  const house = setConstruction(lower(divided, 10, 8), 0, { wallHeight: 12 });
  assert.deepEqual([shown(house, 10, 8), shown(house, 24, 8)], [3.5, 12]);
});

const groundHit = (model, x, z) => firstHit(model, [x, 40, z], [0, -1, 0]).point.y;

test('the 3D walls, openings and outlines have their own heights', () => {
  const door = addOpening(divided, 0, 'door', wallAt(divided, 10, 8), 8);
  const house = lower(lower(door, 10, 8), 24, 8, 14);
  const model = buildHouse(house);
  close(groundHit(model, 10, 3), 7);
  close(groundHit(model, 10, 8), 7.05, 0.06);
  close(groundHit(model, 24, 8), 14);
  close(groundHit(model, 24, 0), 14);
  close(groundHit(model, 12, 0), 9);
  close(top(model), 14);
  assert.equal(named(model, 'Walls').length, 1);
  // A flush face between two heights shows no upright seam.
  const lines = model.children[0].children.filter((child) => child.isLine && child.userData.fullWall);
  const at = lines.flatMap(({ geometry: { attributes: { position } } }) =>
    Array.from({ length: position.count / 2 }, (_, i) => [0, 1].map((j) => [position.getX(2 * i + j), position.getY(2 * i + j), position.getZ(2 * i + j)])));
  const uprights = at.filter(([a, b]) => a[0] === b[0] && a[2] === b[2]);
  assert.ok(!uprights.some(([a, b]) => Math.abs(a[2] + 0.25) < 1e-6 && a[0] > 23 && a[0] < 24 && Math.min(a[1], b[1]) < 8.9));
  assert.ok(uprights.some(([a, b]) => Math.abs(a[2] + 0.25) < 1e-6 && Math.abs(a[0] - 23.75) < 1e-6 && Math.max(a[1], b[1]) === 14));
});

test('a floor is rebuilt when the floor above changes its walls', () => {
  const low = lower(single, 24, 8);
  const model = buildHouse(low);
  close(groundHit(model, 24, 8), 3.5);
  const next = buildHouse(copyOutsideWalls(addFloor(low)), { previous: model });
  const ground = next.children.find(({ name }) => name === 'Floor 1');
  close(top(named(ground, 'Walls')[0]), 9);
});
