import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addBalcony, addFloor, addRoom, addStairs, copyOutsideWalls, setConstruction, setRoof } from '../src/edits.js';
import { createHouse } from '../src/house.js';
import { buildRoof, effectiveRoof, roofSections, setRoofSection } from '../src/model/roof.js';
import { separateLevels } from '../src/model/inspection.js';
import { parseHouse, serializeHouse, HouseFileError } from '../src/storage.js';
import { stairMetrics } from '../src/stairs.js';
import { close, firstHit, p } from './model-helpers.js';

const room = addRoom(addFloor(createHouse()), 0, p(-16, -14), p(16, 14));
const twin = addRoom(addRoom(room, 1, p(-16, -14), p(-2, 14)), 1, p(2, -14), p(16, 14));
const [west, east, low] = roofSections(twin);
const gable = setRoofSection(twin, west.key, 'gable', 4);
const mixed = setRoofSection(setRoofSection(gable, east.key, 'hip', 9), low.key, 'flat');

test('separate upper roofs, open terraces, pitch and exploded offsets', () => {
  assert.equal(setRoofSection(twin, low.key, 'hip'), twin);
  const roof = buildRoof(mixed);
  separateLevels({ children: [roof] }, 7);
  roof.updateMatrixWorld(true);
  const height = (x) => firstHit(roof, [x, 100, 0], [0, -1, 0]).point.y;
  close(height(-9), 26.5 + 7.25 / 3);
  close(height(9), 26.5 + 7.25 * 9 / 12);
  close(height(0), 9.5);
  assert.deepEqual(setRoof(mixed, 'none'), twin);
});

test('wall thickness keeps one-to-one assignments, global resets and malformed edits', () => {
  const thicker = setConstruction(mixed, 1, { wallThickness: 0.875 });
  const read = (house) => parseHouse(serializeHouse(house));
  assert.deepEqual(read(thicker), thicker);
  assert.deepEqual(roofSections(thicker).map(({ style, pitch }) => [style, pitch]), [['gable', 4], ['hip', 9], ['flat', 6]]);
  const first = mixed.roofSections[0];
  for (const roofSections of [null, [first, first], [{ ...first, key: 'other' }], [{ ...first, key: low.key }],
    ...[0, -2, 5.5, '2', null, 13].map((pitch) => [{ ...first, pitch }])]) {
    assert.throws(() => read({ ...mixed, roofSections }), HouseFileError);
  }
});

test('a merge drops old assignments and a split cannot revive them', () => {
  const merged = addRoom(mixed, 1, p(-2, -14), p(2, 14));
  assert.equal(merged.roofSections, undefined);
  assert.equal(buildRoof(merged), null);
});

test('stair clearance follows actual section pitch', () => {
  const house = copyOutsideWalls(addStairs(room, p(0, 0)));
  const [part] = roofSections(house);
  for (const pitch of [1, 6, 12]) {
    const edited = setRoofSection(house, part.key, 'gable', pitch);
    close(stairMetrics(edited, edited.stairs[0]).headroom, 9 + 8 * pitch / 12);
  }
});

test('a rectangular wing keeps its slope beside a separate irregular flat roof', () => {
  const separate = addRoom(room, 0, p(17, -14), p(30, 14));
  const [first] = roofSections(separate);
  const edited = setRoofSection(setRoof(separate, 'flat'), first.key, 'gable', 6);
  const irregular = addRoom(edited, 0, p(30, -14), p(42, 0));
  const [left, right] = roofSections(irregular);
  assert.equal(left.style, 'gable');
  assert.equal(right.style, 'flat');
  assert.equal(setRoofSection(irregular, right.key, 'hip'), irregular);
  const roof = buildRoof(irregular);
  const hit = (x) => firstHit(roof, [x, 60, 0], [0, -1, 0]);
  close(hit(0).point.y, 16.625);
  assert.equal(hit(16.7).object.userData.section, left.key);
  assert.equal(hit(16.8).object.userData.section, right.key);
});

test('an upper balcony without closed rooms clips only the affected roof', () => {
  const deck = addBalcony(setRoof(room, 'gable'), 1, p(-3, -3), p(3, 3));
  const [part] = roofSections(deck);
  assert.equal(effectiveRoof(deck), 'flat');
  assert.equal(part.style, 'flat');
  assert.equal(setRoofSection(deck, part.key, 'hip'), deck);
  const house = addRoom(deck, 0, p(25, 0), p(35, 20));
  const roof = buildRoof(house);
  const hit = (x, z) => firstHit(roof, [x, 60, z], [0, -1, 0]);
  assert.ok(!hit(0, 0));
  close(hit(5, 0).point.y, 9.5);
  close(hit(30, 10).point.y, 12.125);
  const split = addBalcony(setRoof(room, 'hip'), 1, p(-3, -16), p(3, 16));
  assert.deepEqual(roofSections(split).map((s) => s.style), ['flat', 'flat']);
});

test('adjacent upper balcony trims the eaves without disabling the slope', () => {
  const deck = addBalcony(setRoof(room, 'hip'), 1, p(17, -3), p(22, 3));
  const roof = buildRoof(deck);
  assert.equal(roofSections(deck)[0].style, 'hip');
  assert.ok(firstHit(roof, [16.95, 60, 0], [0, -1, 0]));
  assert.ok(!firstHit(roof, [17.05, 60, 0], [0, -1, 0]));
});
