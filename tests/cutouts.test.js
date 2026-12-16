import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCutout, changeCutout } from '../src/cutouts.js';
import { addFloor, addOpening, addRoom, addWall, duplicateFloor, moveWall, removePart, setConstruction } from '../src/edits.js';
import { heightLimits, setWallHeights, wallHeights } from '../src/heights.js';
import { createHouse } from '../src/house.js';
import { buildHouse } from '../src/model/building.js';
import { buildPlanMarks } from '../src/plan-marks.js';
import { HouseFileError, parseHouse, serializeHouse } from '../src/storage.js';
import { transform } from '../src/transforms.js';
import { createWalk } from '../src/walk.js';
import { isStraight } from '../src/walls.js';
import { close, firstHit, named, p } from './model-helpers.js';

// A 24 by 16 ft room. Wall `top` runs along z = 0.
const room = addRoom(createHouse(), 0, p(0, 0), p(24, 16));
const wallAt = (house, x, z, floor = 0) => house.floors[floor].walls.find(({ a, b }) => isStraight(p(x, z), a, b));
const top = wallAt(room, 12, 0);
const along = (x) => (top.a.x === 0 ? x : 24 - x);
const cut = (type, x = 12, house = room) => addCutout(house, 0, type, top.id, along(x));
const only = (house, floor = 0) => house.floors[floor].openings.at(-1);
const size = ({ width, height, sill }) => [width, height, sill];
const at = (house) => { const { offset } = only(house); return top.a.x === 0 ? offset : 24 - offset; };

test('each shape starts at a useful size and fits smaller walls', () => {
  assert.deepEqual(size(only(cut('arch'))), [4, 7, 0]);
  assert.deepEqual(size(only(cut('circle'))), [3, 3, 3]);
  assert.deepEqual(size(only(cut('rectangle'))), [4, 4, 3]);
  const low = setWallHeights(room, 0, [top.id], 4);
  assert.deepEqual(size(only(cut('arch', 12, low))), [4, 3.5, 0]);
  assert.deepEqual(size(only(cut('circle', 12, low))), [3, 3, 0.5]);
  const short = addWall(createHouse(), 0, p(0, 0), p(3, 0));
  assert.deepEqual(size(only(addCutout(short, 0, 'arch', 'w1', 1.5))), [2, 7, 0]);
  const none = addWall(createHouse(), 0, p(0, 0), p(1.5, 0));
  assert.equal(addCutout(none, 0, 'arch', 'w1', 1), none);
  const tooLow = setWallHeights(room, 0, [top.id], 1);
  assert.equal(addCutout(tooLow, 0, 'arch', top.id, 12), tooLow);
  assert.equal(addCutout(room, 0, 'star', top.id, 12), room);
});

test('a cutout is moved and resized within its wall and between its neighbours', () => {
  const house = cut('rectangle');
  const change = (changes, from = house) => changeCutout(from, 0, only(from).id, changes);
  assert.equal(at(change({ offset: along(5) })), 5);
  assert.equal(at(change({ offset: along(-9) })), 2.5);
  assert.deepEqual(size(only(change({ sill: 99 }))), [4, 4, 4.5]);
  assert.deepEqual(size(only(change({ sill: -2 }))), [4, 4, 0]);
  assert.deepEqual(size(only(change({ height: 99 }))), [4, 5.5, 3]);
  assert.deepEqual(size(only(change({ width: 0, height: 0 }))), [1, 1, 3]);
  assert.equal(only(change({ width: 99 })).width, 23);
  assert.equal(change({ width: NaN }), house);
  assert.equal(change({}), house);
  const door = addOpening(house, 0, 'door', top.id, along(17));
  const wide = changeCutout(door, 0, house.floors[0].openings[0].id, { width: 99 }).floors[0].openings[0];
  assert.equal(wide.width, 15);
  // Circles stay round, and changing the shape keeps the middle.
  const circle = cut('circle');
  assert.deepEqual(size(only(change({ width: 5 }, circle))), [5, 5, 3]);
  assert.deepEqual(size(only(change({ height: 8 }, circle))), [8, 8, 0.5]);
  assert.deepEqual(size(only(change({ type: 'circle' }, cut('arch')))), [4, 4, 1.5]);
  assert.equal(change({ type: 'arch' }, circle).floors[0].openings[0].type, 'arch');
});

test('walls stay above their holes, and a lower ceiling keeps them inside', () => {
  const arch = cut('arch');
  assert.equal(wallHeights(setWallHeights(arch, 0, [top.id], 3))[0].get(top.id), 7.5);
  assert.match(heightLimits(arch, 0, top.id).minReason, /arch/);
  const tall = changeCutout(arch, 0, only(arch).id, { height: 8.5 });
  const lower = setConstruction(tall, 0, { wallHeight: 8 });
  assert.deepEqual(size(only(lower)), [4, 7.5, 0]);
  const high = changeCutout(cut('circle'), 0, only(cut('circle')).id, { sill: 5.5 });
  assert.deepEqual(size(only(setConstruction(high, 0, { wallHeight: 8 }))), [3, 3, 4.5]);
});

test('cutouts follow their walls, copies and files', () => {
  const arch = cut('arch', 6);
  const moved = moveWall(arch, 0, top.id, 0, -2);
  assert.deepEqual(size(only(moved)), [4, 7, 0]);
  const split = addWall(arch, 0, p(12, 0), p(12, 16));
  assert.equal(split.floors[0].openings.length, 1);
  assert.equal(only(split).wallId, wallAt(split, 6, 0).id);
  const copied = duplicateFloor(addFloor(arch), 1);
  assert.deepEqual(size(only(copied, 1)), [4, 7, 0]);
  assert.deepEqual(parseHouse(serializeHouse(copied)), copied);
  assert.equal(removePart(arch, { kind: 'opening', id: only(arch).id, floor: 0 }).floors[0].openings.length, 0);
  const refuses = (changes, type = 'arch') => {
    const bad = structuredClone(cut(type));
    Object.assign(only(bad), changes);
    assert.throws(() => parseHouse(JSON.stringify(bad)), HouseFileError, JSON.stringify(changes));
  };
  for (const changes of [{ width: 0.5 }, { width: '4' }, { height: 9 }, { sill: -1 }, { sill: null }, { width: 24 }, { type: 'star' }]) refuses(changes);
  refuses({ width: 4 }, 'circle');
  const window = addOpening(room, 0, 'window', top.id, 12);
  assert.ok(!('width' in only(parseHouse(serializeHouse(window)))));
});

const through = (model, x, y) => !(firstHit(model, [x, y, -5], [0, 0, 1])?.point.z < 1);

test('3D walls have real holes in the shape that was chosen', () => {
  const arch = buildHouse(cut('arch'));
  for (const [x, y] of [[12, 0.5], [10.1, 4.9], [12, 6.9], [13.3, 6.3]]) assert.ok(through(arch, x, y), `arch at ${x}, ${y}`);
  for (const [x, y] of [[9.9, 3], [10.2, 6.5], [12, 7.1], [13.8, 6.8]]) assert.ok(!through(arch, x, y), `wall at ${x}, ${y}`);
  close(firstHit(arch, [12, 40, 0], [0, -1, 0]).point.y, 9);
  const circle = buildHouse(cut('circle'));
  for (const [x, y] of [[12, 3.1], [12, 5.9], [10.6, 4.5], [13, 5.5]]) assert.ok(through(circle, x, y), `circle at ${x}, ${y}`);
  for (const [x, y] of [[12, 2.9], [10.7, 3.2], [13.3, 5.8], [12, 6.1]]) assert.ok(!through(circle, x, y), `wall at ${x}, ${y}`);
  const rectangle = buildHouse(cut('rectangle'));
  for (const [x, y] of [[10.1, 3.1], [13.9, 6.9]]) assert.ok(through(rectangle, x, y));
  for (const [x, y] of [[10.1, 2.9], [13.9, 7.1]]) assert.ok(!through(rectangle, x, y));
  // The wall's thickness shows inside the hole.
  close(firstHit(rectangle, [12, 5, 0], [0, -1, 0]).point.y, 3);
  close(firstHit(circle, [12, 4.5, 0], [0, -1, 0]).point.y, 3, 0.02);
  assert.equal(named(arch, 'Cutout').length, 1);
});

test('the plan leaves a gap, and Walk goes through holes a person fits', () => {
  const gapAt = (house, x) => !firstHit(buildHouse(house).getObjectByName('Walls'), [x, 40, 0], [0, -1, 0]);
  assert.ok(gapAt(cut('circle'), 12));
  assert.equal(named(buildPlanMarks({ house: cut('circle'), floor: 0 }), 'Cutout lines').length, 1);
  assert.equal(named(buildPlanMarks({ house: cut('arch'), floor: 0 }), 'Cutout lines').length, 0);
  const crosses = (house) => {
    const walk = createWalk(house);
    return walk.move({ x: 12, z: 4, floor: 0, y: 0, flight: null }, 0, -8).z < -2;
  };
  assert.ok(crosses(cut('arch')));
  assert.ok(!crosses(cut('circle')));
  assert.ok(!crosses(cut('rectangle')));
  const small = cut('arch');
  assert.ok(!crosses(changeCutout(small, 0, only(small).id, { height: 5 })));
});

test('a hole pasted under a lower ceiling gets smaller', () => {
  const tall = changeCutout(setConstruction(cut('arch'), 0, { wallHeight: 12 }), 0, only(cut('arch')).id, { height: 11 });
  assert.equal(only(tall).height, 11);
  const pasted = transform(addFloor(tall), { kind: 'wall', id: top.id, floor: 0 }, 'paste', { floor: 1, at: p(12, 0) });
  assert.deepEqual(size(only(pasted, 1)), [4, 8.5, 0]);
});

test('any run of edits leaves a house that opens again', () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * n; };
  const pick = (items) => items[Math.floor(random(items.length))];
  const types = ['arch', 'circle', 'rectangle'];
  let house = addRoom(room, 0, p(24, 0), p(36, 16));
  for (let i = 0; i < 1500; i += 1) {
    const { walls, openings } = house.floors[0];
    const [wall, opening] = [pick(walls), pick(openings)];
    const edits = [
      () => addCutout(house, 0, pick(types), wall.id, random(30)),
      () => addOpening(house, 0, pick(['door', 'window']), wall.id, random(30)),
      () => setWallHeights(house, 0, [wall.id], Math.round(random(32)) / 2),
      () => setConstruction(house, 0, { wallHeight: 8 + Math.round(random(8)) }),
      () => moveWall(house, 0, wall.id, Math.round(random(4) - 2), Math.round(random(4) - 2)),
      ...(opening ? [
        () => changeCutout(house, 0, opening.id, { [pick(['width', 'height', 'sill', 'offset'])]: random(20) - 2 }),
        () => changeCutout(house, 0, opening.id, { type: pick(types) }),
        () => removePart(house, { kind: 'opening', id: opening.id, floor: 0 }),
      ] : []),
    ];
    house = pick(edits)();
    assert.deepEqual(parseHouse(serializeHouse(house)), house, `edit ${i}`);
    const heights = wallHeights(house)[0];
    for (const o of house.floors[0].openings.filter(({ type }) => types.includes(type))) {
      assert.ok(o.sill + o.height <= heights.get(o.wallId) - 0.5 + 1e-6, `edit ${i}`);
    }
  }
});
