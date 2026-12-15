import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHouse } from '../src/house.js';
import { exampleHouse } from '../src/example.js';
import {
  addOpening, addRoom, addStairs, copyOutsideWalls, flipDoor, moveOpening, moveStairs, moveWall, moveWallEnd,
  removePart, rotateStairs, setRoof,
} from '../src/edits.js';
import { HouseFileError, createAutosave, parseHouse, serializeHouse } from '../src/storage.js';

const KEY = 'house-builder:current';
const MESSAGE = "This file isn't a house this page can open.";
const p = (x, z) => ({ x, z });
const fakeStorage = (start) => {
  const data = { ...start };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
};
const throwingStorage = {
  getItem() { throw new Error('denied'); },
  setItem() { throw new Error('full'); },
};
const refuses = (text) => assert.throws(() => parseHouse(text), (e) => e instanceof HouseFileError && e.message === MESSAGE);
const broken = (change, house = exampleHouse()) => { change(house); return JSON.stringify(house); };

test('a house survives saving and opening', () => {
  assert.deepEqual(parseHouse(serializeHouse(exampleHouse())), exampleHouse());
  assert.deepEqual(parseHouse(serializeHouse(createHouse())), createHouse());
});

test('every edit result survives a round trip', () => {
  let house = exampleHouse();
  const door = house.floors[0].openings.find((o) => o.type === 'door');
  const results = [house];
  const keep = (next) => { results.push(next); house = next; };
  keep(flipDoor(house, 0, door.id));
  keep(addStairs(house, p(4, 4)));
  keep(rotateStairs(house, house.stairs[0].id));
  keep(moveStairs(house, house.stairs[0].id, p(5.5, 6)));
  keep(copyOutsideWalls(house));
  keep(addRoom(house, 1, p(2, 2), p(8, 8)));
  keep(setRoof(house, 'gable'));
  const window0 = house.floors[0].openings.find((o) => o.type === 'window');
  keep(moveOpening(house, 0, window0.id, window0.wallId, window0.offset + 1));
  keep(addOpening(house, 0, 'window', house.floors[0].walls[0].id, 7));
  keep(moveWall(house, 0, house.floors[0].walls[2].id, 1, 0));
  keep(moveWallEnd(house, 0, p(0, 0), p(-1, -1)));
  keep(removePart(house, { kind: 'wall', id: house.floors[0].walls[0].id, floor: 0 }));
  keep(removePart(house, { kind: 'stairs', id: house.stairs[0].id }));
  const full = results.find((h) => h.floors[1].walls.length > 0 && h.roof === 'gable');
  assert.ok(full);
  const flipped = results.find((h) => h.floors[0].openings.some((o) => o.flip));
  assert.ok(flipped);
  for (const result of results) assert.deepEqual(parseHouse(serializeHouse(result)), result);
});

test('a house with stairs, two floors, a flipped door and a gable roof survives', () => {
  let house = exampleHouse();
  house = flipDoor(house, 0, house.floors[0].openings.find((o) => o.type === 'door').id);
  house = addStairs(house, p(2, 2));
  house = rotateStairs(house, house.stairs[0].id);
  house = setRoof(copyOutsideWalls(house), 'gable');
  assert.equal(house.roof, 'gable');
  assert.ok(house.stairs.length === 1 && house.floors[1].walls.length > 0);
  assert.deepEqual(parseHouse(serializeHouse(house)), house);
});

test('damaged files are refused', () => {
  for (const text of ['', '{', '[]', 'null', '7', '"x"', '{"version":2}',
    broken((h) => { h.floors[0].walls[0].a.x = null; }),
    broken((h) => { h.floors[0].walls[0].a.x = 1e9; }),
    broken((h) => { h.floors[0].walls[0].a.x = '3'; }),
    broken((h) => { h.floors[0].walls[1].id = h.floors[0].walls[0].id; }),
    broken((h) => { h.floors[0].openings[0].wallId = 'missing'; }),
    broken((h) => { h.floors.pop(); }),
  ]) refuses(text);
});

test('more damage is refused', () => {
  const nonFinite = '{"version":1,"nextId":1,"roof":"none","floors":[{"walls":[{"id":"w1","a":{"x":1e999,"z":0},"b":{"x":5,"z":0}}],"openings":[]},{"walls":[],"openings":[]}],"stairs":[]}';
  const cases = [
    nonFinite,
    broken((h) => { h.floors[0].walls[0].id = ''; }),
    broken((h) => { h.floors[0].walls[0].id = 7; }),
    broken((h) => { h.floors[0].walls[0].id = 'w'.repeat(41); }),
    broken((h) => { h.floors[0].openings[0].type = 'stairs'; }),
    broken((h) => { h.floors[0].openings[0].type = 'door2'; }),
    broken((h) => { h.floors[0].openings[0].flip = 'yes'; }),
    broken((h) => { delete h.floors[0].openings[0].flip; }),
    broken((h) => { h.roof = 'pointy'; }),
    broken((h) => { h.floors[0].walls[0].b = { ...h.floors[0].walls[0].a, x: h.floors[0].walls[0].a.x + 0.001 }; }),
    broken((h) => { h.floors[0].openings[0].offset = -3; }),
    broken((h) => { h.floors[0].openings[0].offset = 1e6; }),
    broken((h) => { h.floors[0].openings[0].offset = 'a'; }),
    broken((h) => { h.floors[0].openings[1].wallId = h.floors[0].openings[0].wallId; h.floors[0].openings[1].offset = h.floors[0].openings[0].offset + 0.5; }),
    broken((h) => { h.floors[0].openings[1].id = h.floors[0].openings[0].id; }),
    broken((h) => { h.floors[0].openings[0].wallId = h.floors[1].walls[0]?.id ?? 'w999'; }),
    broken((h) => { h.nextId = 0; }),
    broken((h) => { h.nextId = 1.5; }),
    broken((h) => { h.nextId = Number.MAX_SAFE_INTEGER + 2; }),
    broken((h) => { h.nextId = '30'; }),
    broken((h) => { h.floors = 'x'; }),
    broken((h) => { h.floors[0].walls = {}; }),
    broken((h) => { h.stairs = null; }),
    broken((h) => { h.stairs = [{ id: 's1', x: 0, z: 0, turn: 4 }]; }),
    broken((h) => { h.stairs = [{ id: 's1', x: 0, z: 0, turn: 1.5 }]; }),
    broken((h) => { h.stairs = [{ id: 's1', x: 5000, z: 0, turn: 0 }]; }),
    broken((h) => { h.stairs = [{ id: h.floors[0].walls[0].id, x: 0, z: 0, turn: 0 }]; }),
    broken((h) => { h.floors[0].walls[0] = null; }),
    broken((h) => { h.floors[0].walls[0].a = [1, 2]; }),
  ];
  for (const text of cases) refuses(text);
});

test('size limits are enforced', () => {
  const wall = (i) => ({ id: `w${i + 1}`, a: p(0, 0), b: p(1, 0) });
  const house = createHouse();
  house.nextId = 5000;
  house.floors[0].walls = Array.from({ length: 2001 }, (_, i) => wall(i));
  refuses(JSON.stringify(house));
  house.floors[0].walls = Array.from({ length: 2000 }, (_, i) => wall(i));
  parseHouse(JSON.stringify(house));

  const stairs = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, x: 0, z: 0, turn: 0 }));
  const withStairs = (n) => ({ ...createHouse(), nextId: 500, stairs: stairs(n) });
  parseHouse(JSON.stringify(withStairs(200)));
  refuses(JSON.stringify(withStairs(201)));

  refuses(' '.repeat(5 * 1024 * 1024 + 1));
  refuses(undefined);
  refuses(42);
});

test('too many openings on a floor are refused, and 2000 are checked quickly', () => {
  const house = createHouse();
  house.floors[0].walls = Array.from({ length: 2000 }, (_, i) => ({ id: `w${i + 1}`, a: p(-1000, -1000 + i), b: p(1000, -1000 + i) }));
  house.floors[0].openings = Array.from({ length: 2000 }, (_, i) => ({ id: `o${i + 1}`, wallId: `w${i + 1}`, type: 'door', offset: 100, flip: false }));
  house.nextId = 5000;
  const started = performance.now();
  assert.equal(parseHouse(JSON.stringify(house)).floors[0].openings.length, 2000);
  assert.ok(performance.now() - started < 1000);

  // A long wall full of doors, packed edge to edge.
  const packed = createHouse();
  packed.floors[0].walls = [{ id: 'w1', a: p(-1000, 0), b: p(1000, 0) }];
  packed.floors[0].openings = Array.from({ length: 660 }, (_, i) => ({ id: `o${i + 2}`, wallId: 'w1', type: 'door', offset: 2 + i * 3, flip: false }));
  packed.nextId = 700;
  const packedStart = performance.now();
  parseHouse(JSON.stringify(packed));
  assert.ok(performance.now() - packedStart < 1000);

  house.floors[0].openings.push({ id: 'o2001', wallId: 'w1', type: 'door', offset: 900, flip: false });
  refuses(JSON.stringify(house));

  // Every opening on top of the others is refused, without grinding.
  const stacked = createHouse();
  stacked.floors[0].walls = [{ id: 'w1', a: p(-1000, 0), b: p(1000, 0) }];
  stacked.floors[0].openings = Array.from({ length: 2000 }, (_, i) => ({ id: `o${i + 2}`, wallId: 'w1', type: 'window', offset: 50, flip: false }));
  stacked.nextId = 3000;
  const stackedStart = performance.now();
  refuses(JSON.stringify(stacked));
  assert.ok(performance.now() - stackedStart < 1000);
});

test('unknown fields are dropped and prototype tricks do nothing', () => {
  const house = exampleHouse();
  const text = JSON.stringify(house)
    .replace('"version":1', '"version":1,"extra":{"a":1},"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}')
    .replace('"stairs":[]', '"stairs":[]');
  const parsed = parseHouse(text);
  assert.deepEqual(parsed, house);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.getPrototypeOf(parsed), Object.prototype);
  assert.equal('extra' in parsed, false);

  const wallText = JSON.stringify(house).replace('"a":{"x"', '"junk":1,"__proto__":{"x":1},"a":{"x"');
  const wall = parseHouse(wallText).floors[0].walls[0];
  assert.deepEqual(Object.keys(wall).sort(), ['a', 'b', 'id']);
  assert.equal(({}).x, undefined);

  // An id called __proto__ is just an id.
  const odd = createHouse();
  odd.floors[0].walls = [{ id: '__proto__', a: p(0, 0), b: p(5, 0) }];
  const result = parseHouse(JSON.stringify(odd));
  assert.equal(result.floors[0].walls[0].id, '__proto__');
  odd.floors[0].walls.push({ id: '__proto__', a: p(0, 1), b: p(5, 1) });
  refuses(JSON.stringify(odd));
});

test('a low nextId is raised above every id in use', () => {
  const house = exampleHouse();
  house.nextId = 1;
  const parsed = parseHouse(JSON.stringify(house));
  const used = [...parsed.floors.flatMap((f) => [...f.walls, ...f.openings]), ...parsed.stairs]
    .map((x) => Number(/(\d+)$/.exec(x.id)[1]));
  assert.equal(parsed.nextId, Math.max(...used) + 1);
  const fine = exampleHouse();
  assert.equal(parseHouse(JSON.stringify(fine)).nextId, fine.nextId);
});

test('the result shares nothing with the parsed data', () => {
  const house = parseHouse(serializeHouse(exampleHouse()));
  const again = parseHouse(serializeHouse(house));
  assert.notEqual(again.floors[0].walls[0], house.floors[0].walls[0]);
});

test('autosave reports trouble and keeps damaged text', () => {
  const store = fakeStorage({ [KEY]: '{oops' });
  assert.deepEqual(createAutosave(store).load(), { house: null, problem: true });
  assert.equal(store.getItem(KEY), '{oops');
  assert.deepEqual(createAutosave(fakeStorage({})).load(), { house: null, problem: false });
  assert.equal(createAutosave(throwingStorage).save(createHouse()), false);
});

test('autosave saves and loads a house', () => {
  const store = fakeStorage({});
  const autosave = createAutosave(store);
  assert.equal(autosave.save(exampleHouse()), true);
  assert.deepEqual(autosave.load(), { house: exampleHouse(), problem: false });
  assert.equal(store.getItem(KEY), serializeHouse(exampleHouse()));
});

test('autosave survives storage that throws on any access', () => {
  assert.deepEqual(createAutosave(throwingStorage).load(), { house: null, problem: true });
  const hostile = new Proxy({}, { get() { throw new Error('blocked'); } });
  const autosave = createAutosave(hostile);
  assert.deepEqual(autosave.load(), { house: null, problem: true });
  assert.equal(autosave.save(createHouse()), false);
  assert.deepEqual(createAutosave(null).load(), { house: null, problem: true });
  assert.deepEqual(createAutosave(fakeStorage({ [KEY]: 12 })).load(), { house: null, problem: true });
});

test('autosave treats another version as a problem', () => {
  const store = fakeStorage({ [KEY]: '{"version":2}' });
  assert.deepEqual(createAutosave(store).load(), { house: null, problem: true });
  assert.equal(store.getItem(KEY), '{"version":2}');
});
