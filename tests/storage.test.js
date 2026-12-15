import { addFloor } from '../src/edits.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHouse } from '../src/house.js';
import { exampleHouse } from '../src/example.js';
import {
  addOpening, addRoom, addStairs, addWall, copyOutsideWalls, flipDoor, moveOpening, moveStairs, moveWall, moveWallEnd,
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

test('whatever edits are made, in any order, the house can be saved and opened', () => {
  let seed = 23;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  let refused = 0;
  for (let run = 0; run < 60; run += 1) {
    // Some houses sit in a corner of the largest plan, so edits run over its edge.
    const middle = run % 3 === 0 ? 990 : 0;
    const size = run % 2 ? 1 : 0.5;
    const near = () => middle + (random() - 0.5) * 60;
    // On the grid, or anywhere.
    const point = () => (run % 4 ? p(Math.round(near() / size) * size, Math.round(near() / size) * size) : p(near(), near()));
    const shift = () => Math.round((random() - 0.5) * 48) / 2;
    let house = addFloor(createHouse());
    for (let step = 0; step < 25; step += 1) {
      const floor = random() < 0.75 ? 0 : 1;
      const { walls, openings } = house.floors[floor];
      const [wall, opening, stairs] = [pick(walls), pick(openings), pick(house.stairs)];
      const ends = [point(), point()];
      const next = pick([
        () => addWall(house, floor, ...ends),
        () => addWall(house, floor, ...ends),
        () => addRoom(house, floor, ...ends),
        () => addOpening(house, floor, pick(['door', 'window']), wall?.id, random() * 20),
        () => addOpening(house, floor, pick(['door', 'window']), wall?.id, random() * 20),
        () => moveOpening(house, floor, opening?.id, wall?.id, random() * 20),
        () => flipDoor(house, floor, opening?.id),
        () => addStairs(house, ends[0]),
        () => moveStairs(house, stairs?.id, ends[0]),
        () => rotateStairs(house, stairs?.id),
        () => moveWall(house, floor, wall?.id, shift(), shift()),
        () => moveWallEnd(house, floor, wall?.a ?? ends[0], ends[1]),
        () => removePart(house, { kind: pick(['wall', 'opening', 'stairs']), id: pick([wall, opening, stairs])?.id, floor }),
        () => copyOutsideWalls(house),
        () => setRoof(house, pick(['none', 'flat', 'gable', 'hip'])),
      ])();
      if (next === house && ends.some(({ x, z }) => Math.max(x, z) > 1000)) refused += 1;
      house = next;
      assert.deepEqual(parseHouse(serializeHouse(house)), house, `run ${run}, step ${step}`);
    }
  }
  assert.ok(refused > 50, 'some edits ran over the edge');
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
  for (const text of ['', '{', '[]', 'null', '7', '"x"', '{"version":3}',
    broken((h) => { h.floors[0].walls[0].a.x = null; }),
    broken((h) => { h.floors[0].walls[0].a.x = 1e9; }),
    broken((h) => { h.floors[0].walls[0].a.x = '3'; }),
    broken((h) => { h.floors[0].walls[1].id = h.floors[0].walls[0].id; }),
    broken((h) => { h.floors[0].openings[0].wallId = 'missing'; }),
    broken((h) => { h.floors = []; }),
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
    broken((h) => { h.floors[0].openings[0].wallId = h.floors[1].walls[0].id; }, copyOutsideWalls(exampleHouse())),
    broken((h) => { h.nextId = 0; }),
    broken((h) => { h.nextId = 1.5; }),
    broken((h) => { h.nextId = Number.MAX_SAFE_INTEGER + 2; }),
    broken((h) => { h.nextId = '30'; }),
    broken((h) => { h.floors = 'x'; }),
    broken((h) => { h.floors[0].walls = {}; }),
    broken((h) => { h.stairs = null; }),
    broken((h) => { h.stairs = [{ floor: 0, id: 's1', x: 0, z: 0, turn: 4 }]; }),
    broken((h) => { h.stairs = [{ floor: 0, id: 's1', x: 0, z: 0, turn: 1.5 }]; }),
    broken((h) => { h.stairs = [{ floor: 0, id: 's1', x: 5000, z: 0, turn: 0 }]; }),
    broken((h) => { h.stairs = [{ floor: 0, id: h.floors[0].walls[0].id, x: 0, z: 0, turn: 0 }]; }),
    broken((h) => { h.floors[0].walls[0] = null; }),
    broken((h) => { h.floors[0].walls[0].a = [1, 2]; }),
  ];
  for (const text of cases) refuses(text);
});

test('size limits are enforced', () => {
  const wall = (i) => ({ id: `w${i + 1}`, a: p(0, i / 4), b: p(1, i / 4) });
  const house = createHouse();
  house.nextId = 5000;
  house.floors[0].walls = Array.from({ length: 2001 }, (_, i) => wall(i));
  refuses(JSON.stringify(house));
  house.floors[0].walls = Array.from({ length: 2000 }, (_, i) => wall(i));
  parseHouse(JSON.stringify(house));

  const stairs = (n) => Array.from({ length: n }, (_, i) => ({ floor: 0, id: `s${i + 1}`, x: 0, z: 0, turn: 0 }));
  const withStairs = (n) => ({ ...addFloor(createHouse()), nextId: 500, stairs: stairs(n) });
  parseHouse(JSON.stringify(withStairs(200)));
  refuses(JSON.stringify(withStairs(201)));

  refuses(' '.repeat(5 * 1024 * 1024 + 1));
  refuses(undefined);
  refuses(42);
});

// A house with these [x, z, x, z] lines as its Floor 1 or Floor 2 walls, joined or not.
const withWalls = (lines, floor = 0) => {
  const house = addFloor(createHouse());
  house.nextId = 5000;
  house.floors[floor].walls = lines.map(([ax, az, bx, bz], i) => ({ id: `w${i + 1}`, a: p(ax, az), b: p(bx, bz) }));
  return JSON.stringify(house);
};

test('walls that cross, touch or overlap without being joined are refused', () => {
  for (const lines of [
    [[0, 0, 10, 10], [0, 10, 10, 0]], // a cross
    [[0, 0, 10, 0], [5, 0, 5, 8]], // a T
    [[0, 0, 10, 0], [5, 0.004, 5, 8]], // nearly a T
    [[0, 0, 10, 0], [5, -0.002, 5, 8]], // just past a T
    [[0, 0, 10, 0], [5, 0, 15, 0]], // overlapping
    [[0, 0, 10, 0], [0, 0, 5, 0]], // overlapping from a shared end
    [[0, 0, 10, 0], [2, 0, 8, 0]], // one inside the other
    [[0, 0, 10, 0], [0, 0, 10, 0]], // the same twice
    [[0, 0, 10, 0], [10, 0, 0, 0]], // and backwards
    [[0, 0, 10, 0], [0.002, 0, 10.002, 0]], // almost the same
    [[0, 0, 100, 0], [0, 1, 100, -0.5]], // at a shallow angle
    [[0, 0, 5, 0], [5, 0, 10, 0]], // one straight wall in two pieces
    [[0, 0, 0.05, 0]], // too short to keep
    [[0, 0, 0.0999984, 0]], // only just too short
    [[0, 0, 10, 0], [5, 0.0099995, 5, 8]], // only just a T
    [[0, 0, 10, 0], [10.01, 0.000001, 10.01, 8]], // ends that joining takes for one
  ]) {
    for (const floor of [0, 1]) {
      refuses(withWalls(lines, floor));
      refuses(withWalls([...lines].reverse(), floor));
    }
  }
  // Joined, or clear of each other.
  for (const lines of [
    [[0, 0, 5, 0], [5, 0, 10, 0], [5, 0, 5, 8]],
    [[0, 0, 10, 0], [5, 0.02, 5, 8]],
    [[0, 0, 10, 0], [10.02, 0, 15, 0]],
    [[0, 0, 10, 0], [0, 0, 10, 0.5]],
    [[0, 0, 0.1, 0]],
    [[0, 0, 10, 0], [5, 0.010001, 5, 8]],
  ]) parseHouse(withWalls(lines));
});

test('walls that would take minutes to join are refused at once', () => {
  const many = (count, line) => Array.from({ length: count }, (_, i) => line(i));
  for (const lines of [
    many(400, (i) => (i % 2 ? [i, 0, i, 400] : [0, i, 400, i])), // a grid
    many(2000, (i) => [i / 2, 0, i / 2 + 0.5, 0]), // one long line in pieces
    many(2000, (i) => [i % 50, Math.floor(i / 50), (i % 50) + 0.05, Math.floor(i / 50)]), // crumbs
    many(2000, (i) => [i % 50, Math.floor(i / 50), (i % 50) + 0.0999985, Math.floor(i / 50)]), // larger crumbs
  ]) {
    const text = withWalls(lines);
    const start = performance.now();
    refuses(text);
    assert.ok(performance.now() - start < 1000);
  }
});

test('2000 openings on a floor are accepted and one more is refused', () => {
  const house = createHouse();
  house.floors[0].walls = Array.from({ length: 2000 }, (_, i) => ({ id: `w${i + 1}`, a: p(-1000, -1000 + i), b: p(1000, -1000 + i) }));
  house.floors[0].openings = Array.from({ length: 2000 }, (_, i) => ({ id: `o${i + 1}`, wallId: `w${i + 1}`, type: 'door', offset: 100, flip: false }));
  house.nextId = 5000;
  assert.equal(parseHouse(JSON.stringify(house)).floors[0].openings.length, 2000);
  house.floors[0].openings.push({ id: 'o2001', wallId: 'w1', type: 'door', offset: 900, flip: false });
  refuses(JSON.stringify(house));
});

test('a wall packed with doors edge to edge is accepted, and doors on top of each other are refused', () => {
  const withOpenings = (count, opening) => ({
    ...createHouse(),
    nextId: 3000,
    floors: [
      { walls: [{ id: 'w1', a: p(-1000, 0), b: p(1000, 0) }], openings: Array.from({ length: count }, (_, i) => ({ id: `o${i + 2}`, wallId: 'w1', flip: false, ...opening(i) })) },
      { walls: [], openings: [] },
    ],
  });
  const packed = withOpenings(660, (i) => ({ type: 'door', offset: 2 + i * 3 }));
  assert.deepEqual(parseHouse(JSON.stringify(packed)), packed);
  refuses(JSON.stringify(withOpenings(2000, () => ({ type: 'window', offset: 50 }))));
});

test('unknown fields are dropped and prototype tricks do nothing', () => {
  const house = exampleHouse();
  const text = JSON.stringify(house)
    .replace('"version":2', '"version":2,"extra":{"a":1},"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}');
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

test('the result holds none of the objects read from the file', (t) => {
  const parse = t.mock.method(JSON, 'parse');
  const house = parseHouse(serializeHouse(setRoof(addStairs(copyOutsideWalls(exampleHouse()), p(4, 4)), 'flat')));
  const objectsIn = (value) => (value && typeof value === 'object' ? [value, ...Object.values(value).flatMap(objectsIn)] : []);
  const read = new Set(objectsIn(parse.mock.calls[0].result));
  assert.ok(read.size > 50);
  assert.ok(objectsIn(house).every((object) => !read.has(object)));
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
  const store = fakeStorage({ [KEY]: '{"version":3}' });
  assert.deepEqual(createAutosave(store).load(), { house: null, problem: true });
  assert.equal(store.getItem(KEY), '{"version":3}');
});

test('autosave tells blocked storage from a damaged house', () => {
  const blocked = createAutosave(throwingStorage);
  blocked.load();
  assert.equal(blocked.isBlocked, true);
  const damaged = createAutosave(fakeStorage({ [KEY]: '{oops' }));
  damaged.load();
  assert.equal(damaged.isBlocked, false);
});

test('a house another tab saved is handed over once', () => {
  const store = fakeStorage({});
  const [here, there] = [createAutosave(store), createAutosave(store)];
  here.load();
  assert.equal(here.readNewer(), null);
  there.save(exampleHouse());
  assert.deepEqual(here.readNewer(), exampleHouse());
  assert.equal(here.readNewer(), null);
  here.save(createHouse());
  assert.equal(here.readNewer(), null, 'its own save is not newer');
  assert.deepEqual(there.readNewer(), createHouse());

  // Text that can't be read, cleared storage and blocked storage are all ignored.
  store.setItem(KEY, '{oops');
  assert.equal(here.readNewer(), null);
  assert.equal(createAutosave(fakeStorage({})).readNewer(), null);
  assert.equal(createAutosave(throwingStorage).readNewer(), null);
  const untouched = createAutosave(fakeStorage({ [KEY]: '{oops' }));
  untouched.load();
  assert.equal(untouched.readNewer(), null);
});
