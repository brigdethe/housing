import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCutout } from '../src/cutouts.js';
import { addFloor, addOpening, addRoom, addWall, changedParts, duplicateFloor, moveOpening, moveWall, removePart } from '../src/edits.js';
import { setWallHeights } from '../src/heights.js';
import { createHouse } from '../src/house.js';
import { buildHouse } from '../src/model/building.js';
import {
  addPart, changePart, createTerrain, raisedBy, removeOutsidePart, setCanopy, setGrass, setRail, setRaised, setSteps, stepsOf,
} from '../src/outside.js';
import { buildPlanMarks } from '../src/plan-marks.js';
import { HouseFileError, parseHouse, serializeHouse } from '../src/storage.js';
import { createWalk } from '../src/walk.js';
import { isStraight } from '../src/walls.js';
import { bottom, close, firstHit, named, p, top } from './model-helpers.js';

// A 24 by 16 ft room with a door in the middle of its front wall, along z = 16.
const room = addRoom(createHouse(), 0, p(0, 0), p(24, 16));
const wallAt = (house, x, z, floor = 0) => house.floors[floor].walls.find(({ a, b }) => isStraight(p(x, z), a, b));
const front = wallAt(room, 12, 16);
const plain = addOpening(room, 0, 'door', front.id, 12);
const door = plain.floors[0].openings[0].id;
const withSteps = setSteps(plain, door, {});
const opening = (house, floor = 0) => house.floors[floor].openings[0];
const parts = (house) => house.outside.parts;

test('steps fit their door, raise the house once and bring grass', () => {
  assert.deepEqual(opening(withSteps).steps, { width: 6, landing: 4 });
  assert.deepEqual(withSteps.outside, { grass: true, height: 2 });
  assert.equal(raisedBy(plain), 0.5);
  const low = setSteps(setGrass(setGrass(setRaised(plain, 1), true), false), door, {});
  assert.deepEqual(low.outside, { height: 1, grass: false });
  assert.deepEqual(opening(setSteps(withSteps, door, { width: 99, landing: 0, rail: 'posts' })).steps, { width: 40, landing: 2, rail: 'posts' });
  assert.equal(setSteps(withSteps, door, { width: NaN }), withSteps);
  assert.equal(setSteps(withSteps, door, { rail: 'gold' }), withSteps);
  assert.ok(!('rail' in opening(setSteps(setSteps(withSteps, door, { rail: 'bars' }), door, { rail: undefined })).steps));
  assert.ok(!('steps' in opening(setSteps(withSteps, door, null))));
  assert.equal(setRaised(withSteps, 9).outside.height, 4);
});

test('steps need a way out, on the outside, downstairs', () => {
  const window = addOpening(room, 0, 'window', front.id, 12);
  assert.equal(setSteps(window, opening(window).id, {}), window);
  const round = addCutout(room, 0, 'circle', front.id, 12);
  assert.equal(setSteps(round, opening(round).id, {}), round);
  const arch = addCutout(room, 0, 'arch', front.id, 12);
  assert.equal(opening(setSteps(arch, opening(arch).id, {})).steps.width, 7);
  const divided = addWall(room, 0, p(12, 0), p(12, 16));
  const inner = addOpening(divided, 0, 'door', wallAt(divided, 12, 8).id, 8);
  assert.equal(setSteps(inner, opening(inner).id, {}), inner);
  assert.equal(setCanopy(inner, 0, opening(inner).id, {}), inner);
  // Steps that end up indoors are kept, but don't show.
  const enclosed = addRoom(withSteps, 0, p(0, 16), p(24, 30));
  assert.equal(stepsOf(enclosed).length, 0);
  assert.ok(opening(enclosed).steps);
});

test('steps and porch roofs follow their door, and only the roof is copied upstairs', () => {
  const house = setCanopy(withSteps, 0, door, { style: 'flat' });
  assert.deepEqual(opening(house).canopy, { width: 6, depth: 4, style: 'flat', posts: true });
  const moved = moveOpening(moveWall(house, 0, front.id, 0, 3), 0, door, front.id, 6);
  assert.deepEqual(opening(moved).steps, opening(house).steps);
  close(stepsOf(moved)[0].frame.face.z, 19.25);
  const copied = duplicateFloor(addFloor(house), 1);
  assert.ok(opening(copied, 1).canopy && !opening(copied, 1).steps);
  assert.equal(removePart(house, { kind: 'opening', id: door, floor: 0 }).floors[0].openings.length, 0);
});

test('ground parts are added, changed within limits and removed', () => {
  const tree = addPart(plain, 'tree', p(30, 5));
  assert.deepEqual(parts(tree), [{ id: `g${plain.nextId}`, type: 'tree', x: 30, z: 5, size: 14, style: 'round' }]);
  assert.equal(tree.outside.grass, true);
  const id = parts(tree)[0].id;
  assert.equal(parts(changePart(tree, id, { size: 90 }))[0].size, 40);
  assert.equal(changePart(tree, id, { style: 'palm' }), tree);
  assert.equal(changePart(tree, id, { x: 2000 }), tree);
  assert.equal(changePart(tree, id, { size: 14 }), tree);
  assert.equal(changePart(tree, 'g99', { size: 5 }), tree);
  assert.ok(!('parts' in removeOutsidePart(tree, id).outside));
  assert.equal(addPart(plain, 'path', { a: p(0, 0), b: p(0.2, 0) }), plain);
  assert.equal(addPart(plain, 'gnome', p(0, 0)), plain);
  const path = addPart(plain, 'path', { a: p(12, 20), b: p(12, 40) });
  assert.equal(parts(path)[0].width, 4);
});

test('undoing something on the ground counts as a change of Floor 1', () => {
  const before = addFloor(plain);
  assert.deepEqual(changedParts(before, addPart(before, 'tree', p(30, 5))), { floors: [true, false], roof: false });
});

test('files keep every outside part and refuse broken ones', () => {
  let house = setCanopy(setSteps(withSteps, door, { rail: 'glass' }), 0, door, {});
  for (const [type, at] of [['tree', p(30, 5)], ['bush', p(30, 12)], ['path', { a: p(12, 24), b: p(12, 40) }], ['railing', { a: p(0, 24), b: p(8, 24) }]]) house = addPart(house, type, at);
  house = setRail(setWallHeights(house, 0, [wallAt(house, 0, 8).id], 3), 0, 'walls', wallAt(house, 0, 8).id, 'posts');
  assert.deepEqual(parseHouse(serializeHouse(house)), house);
  const refuses = (change) => {
    const bad = structuredClone(house);
    change(bad);
    assert.throws(() => parseHouse(JSON.stringify(bad)), HouseFileError, change.toString());
  };
  refuses((h) => { h.outside.height = 9; });
  refuses((h) => { h.outside.grass = 'yes'; });
  refuses((h) => { h.outside.parts[0].size = 400; });
  refuses((h) => { h.outside.parts[0].style = 'palm'; });
  refuses((h) => { h.outside.parts[0].type = 'constructor'; });
  refuses((h) => { h.outside.parts[0].id = h.outside.parts[1].id; });
  refuses((h) => { h.outside.parts[2].b = null; });
  refuses((h) => { h.outside = []; });
  refuses((h) => { h.floors[0].openings[0].steps.width = '6'; });
  refuses((h) => { h.floors[0].openings[0].canopy.style = 'round'; });
  refuses((h) => { h.floors[0].walls[0].rail = 'rope'; });
  const extra = structuredClone(house);
  Object.assign(extra.outside.parts[0], { junk: 1 });
  assert.deepEqual(parseHouse(JSON.stringify(extra)), house);
  assert.ok(!('outside' in parseHouse(serializeHouse(plain))));
});

test('3D shows steps down to the ground, with grass round the house', () => {
  const model = buildHouse(withSteps);
  assert.equal(bottom(model.getObjectByName('Floor 1')), -2);
  const down = (x, z) => firstHit(model, [x, 60, z], [0, -1, 0])?.point.y;
  close(down(12, 18), 0);
  // Four risers of half a foot, the last of them onto the grass.
  assert.deepEqual([20.7, 21.7, 22.7, 23.7].map((z) => Number(down(12, z).toFixed(3))), [-0.5, -1, -1.5, -2]);
  close(down(16, 18), -2);
  assert.equal(down(400, 400), undefined);
  assert.equal(named(buildHouse(setGrass(withSteps, false)), 'Grass').length, 0);
  assert.equal(buildHouse(plain).getObjectByName('Outside'), undefined);
  // Only all floors and Floor 1 show the ground.
  assert.equal(buildHouse(addFloor(withSteps), { show: '2' }).getObjectByName('Outside'), undefined);
});

test('3D shows porch roofs, railings, paths and plants where they were put', () => {
  const porch = buildHouse(setCanopy(withSteps, 0, door, {}));
  const down = (model, x, z) => firstHit(model, [x, 60, z], [0, -1, 0])?.point.y;
  assert.ok(down(porch, 12, 18) > 8.5 && down(porch, 12, 18) < 9.5);
  assert.ok(down(porch, 14.8, 18) < down(porch, 12, 18));
  assert.equal(named(porch, 'Post').length, 2);
  for (const post of named(porch, 'Post')) close(bottom(post), 0);
  for (const style of ['bars', 'posts', 'glass']) {
    const model = buildHouse(addPart(plain, 'railing', { a: p(0, 24), b: p(8, 24) }));
    const [rail] = named(model, 'Railing');
    close(top(rail), 2.5, 0.2);
    close(bottom(rail), -0.5);
    const railed = buildHouse(setSteps(withSteps, door, { rail: style }));
    close(bottom(named(railed, 'Railing')[0]), -1.5);
  }
  const garden = buildHouse(addPart(addPart(plain, 'tree', p(40, 5)), 'path', { a: p(12, 20), b: p(12, 40) }));
  close(top(named(garden, 'Tree')[0]), 13.5, 0.3);
  assert.ok(down(garden, 12, 30) > -0.5 && down(garden, 12, 30) < -0.3);
  const low = setRail(setWallHeights(room, 0, [wallAt(room, 0, 8).id], 3), 0, 'walls', wallAt(room, 0, 8).id, 'bars');
  close(top(named(buildHouse(low), 'Railing')[0]), 4, 0.2);
  assert.equal(named(buildHouse(setWallHeights(low, 0, [wallAt(room, 0, 8).id], 9)), 'Railing').length, 0);
});

test('the plan draws ground parts lightly on Floor 1', () => {
  const house = addPart(addFloor(withSteps), 'tree', p(30, 5));
  assert.equal(named(buildPlanMarks({ house, floor: 0 }), 'Outside lines').length, 1);
  assert.equal(named(buildPlanMarks({ house, floor: 1 }), 'Outside lines').length, 0);
  assert.equal(named(buildPlanMarks({ house: plain, floor: 0 }), 'Outside lines').length, 0);
});

test('Walk climbs steps, and stops at railings, trees and a raised door without steps', () => {
  const inside = { x: 12, z: 12, floor: 0, y: 0, flight: null };
  const go = (house, from, dx, dz) => createWalk(house).move(from, dx, dz);
  const out = go(withSteps, inside, 0, 20);
  close(out.z, 32, 0.2);
  close(out.y, -2);
  const back = go(withSteps, out, 0, -20);
  close(back.z, 12, 0.2);
  close(back.y, 0);
  assert.ok(go(setRaised(plain, 2), inside, 0, 20).z < 17.5);
  assert.ok(go(setRaised(plain, 0.5), inside, 0, 20).z > 30);
  // Off the side of the landing is a drop, or a railing.
  const landing = { ...inside, z: 18 };
  assert.ok(go(withSteps, landing, 8, 0).x < 15.2);
  assert.ok(go(setRaised(setSteps(withSteps, door, { rail: 'bars' }), 0.5), landing, 8, 0).x < 14.5);
  const outdoors = { ...out, z: 30 };
  assert.ok(go(addPart(withSteps, 'tree', p(20, 30)), outdoors, 20, 0).x < 19.5);
  assert.ok(go(addPart(withSteps, 'railing', { a: p(20, 26), b: p(20, 34) }), outdoors, 20, 0).x < 19.5);
  assert.ok(go(withSteps, outdoors, 20, 0).x > 31);
  // A house without anything outside is walked as before.
  assert.equal(go(plain, inside, 0, 20).y, 0);
  const terrain = createTerrain(withSteps);
  assert.deepEqual([terrain(p(12, 18)), terrain(p(12, 50))], [-0, -2].map((n) => n + 0));
});

test('outside parts survive hundreds of random edits, files and drawings', () => {
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const spot = () => p(Math.round(random() * 60) - 20, Math.round(random() * 50) - 15);
  let house = withSteps;
  for (let i = 0; i < 400; i += 1) {
    const { walls, openings } = house.floors[0];
    const some = house.outside?.parts?.length ? pick(house.outside.parts) : null;
    const next = pick([
      () => addPart(house, pick(['tree', 'bush']), spot()),
      () => addPart(house, pick(['path', 'railing']), { a: spot(), b: spot() }),
      () => (some ? changePart(house, some.id, { size: random() * 50, width: random() * 15, style: pick(['pine', 'glass', 'x']) }) : house),
      () => (some ? removeOutsidePart(house, some.id) : house),
      () => (openings.length ? setSteps(house, pick(openings).id, pick([null, {}, { width: random() * 50, rail: 'posts' }])) : house),
      () => (openings.length ? setCanopy(house, 0, pick(openings).id, pick([null, {}, { style: 'flat', depth: random() * 15 }])) : house),
      () => setRail(house, 0, 'walls', pick(walls).id, pick(['bars', 'glass', undefined])),
      () => setRaised(house, random() * 6),
      () => setGrass(house, random() > 0.3),
      () => addWall(house, 0, spot(), spot()),
      () => setWallHeights(house, 0, [pick(walls).id], 2 + Math.round(random() * 8)),
      () => addOpening(house, 0, pick(['door', 'window']), pick(walls).id, 4),
    ])();
    if (next.floors[0].walls.length > 30 || next.floors[0].walls.length === 0) continue;
    house = next;
    assert.deepEqual(parseHouse(serializeHouse(house)), house, `edit ${i}`);
    if (i % 20 === 0) {
      const model = buildHouse(house);
      model.traverse(({ geometry }) => {
        if (geometry) assert.ok(geometry.attributes.position.array.every(Number.isFinite), `edit ${i}`);
      });
      buildPlanMarks({ house, floor: 0 });
      createWalk(house);
    }
  }
});
