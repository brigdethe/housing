import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, pointOnWall, wallLength } from '../src/house.js';
import { connectFloor, isConnected } from '../src/walls.js';

const walls = (...lines) => lines.map(([x1, z1, x2, z2], i) => ({ id: `w${i + 1}`, a: { x: x1, z: z1 }, b: { x: x2, z: z2 } }));
const opening = (id, wallId, offset, type = 'door', flip = false) => ({ id, wallId, type, offset, flip });
const connectWith = (lines, openings) => connectFloor({ walls: walls(...lines), openings }, 100);
const connect = (lines, { door } = {}) => connectWith(lines, door === undefined ? [] : [opening('o1', 'w1', door)]).floor;
const openingPoint = (floor, o) => pointOnWall(floor.walls.find((w) => w.id === o.wallId), o.offset);
const doorX = (floor) => openingPoint(floor, floor.openings[0]).x;
const ids = (floor) => floor.walls.map((w) => w.id);
const line = (wall) => [wall.a.x, wall.a.z, wall.b.x, wall.b.z];

const box = [[0, 0, 20, 0], [20, 0, 20, 12], [20, 12, 0, 12], [0, 12, 0, 0]];

function assertSettled(result) {
  const again = connectFloor(result.floor, result.nextId);
  assert.deepEqual(again, result);
}

function assertOpeningsFit({ walls: all, openings }) {
  for (const wall of all) {
    const spans = openings
      .filter((o) => o.wallId === wall.id)
      .map((o) => [o.offset - SIZES[o.type].width / 2, o.offset + SIZES[o.type].width / 2])
      .sort((p, q) => p[0] - q[0]);
    let free = SIZES.openingMargin;
    for (const [start, end] of spans) {
      assert.ok(start >= free - 1e-9);
      free = end;
    }
    if (spans.length) assert.ok(free <= wallLength(wall) - SIZES.openingMargin + 1e-9);
  }
  assert.ok(openings.every((o) => all.some((w) => w.id === o.wallId)));
}

test('a divider splits the walls it touches', () => {
  assert.equal(connect([...box, [10, 0, 10, 12]]).walls.length, 7);
});
test('overlapping and continuing walls become one', () => {
  assert.equal(connect([[0, 0, 10, 0], [5, 0, 15, 0]]).walls.length, 1);
  assert.equal(connect([[0, 0, 10, 0], [10, 0, 20, 0]]).walls.length, 1);
});
test('a door slides off a new junction, or goes when it cannot fit', () => {
  assert.equal(doorX(connect([[0, 0, 20, 0], [11, 0, 11, 8]], { door: 10 })), 9);
  assert.equal(connect([[0, 0, 6, 0], [3, 0, 3, 8]], { door: 3 }).openings.length, 0);
});

test('the first piece keeps the id and the rest use the next ids', () => {
  const { floor, nextId } = connectWith([[0, 0, 20, 0], [10, -5, 10, 5]], []);
  assert.deepEqual(ids(floor), ['w1', 'w100', 'w2', 'w101']);
  assert.deepEqual(line(floor.walls[0]), [0, 0, 10, 0]);
  assert.equal(nextId, 102);
});
test('a merged wall keeps the lower id, compared as a number', () => {
  const pair = [{ id: 'w10', a: { x: 0, z: 0 }, b: { x: 10, z: 0 } }, { id: 'w9', a: { x: 20, z: 0 }, b: { x: 10, z: 0 } }];
  const { floor, nextId } = connectFloor({ walls: pair, openings: [] }, 11);
  assert.deepEqual(floor.walls, [{ id: 'w9', a: { x: 20, z: 0 }, b: { x: 0, z: 0 } }]);
  assert.equal(nextId, 11);
});
test('ends within 0.01 ft join; a wider gap stays open', () => {
  assert.equal(connect([[0, 0, 10, 0], [10.008, 0, 20, 0]]).walls.length, 1);
  assert.equal(connect([[0, 0, 10, 0], [10.05, 0, 20, 0]]).walls.length, 2);
});
test('repeated and reversed copies of a wall leave one', () => {
  assert.deepEqual(ids(connect([[0, 0, 10, 0], [10, 0, 0, 0], [0, 0, 10, 0]])), ['w1']);
});
test('an overshoot shorter than 0.1 ft is trimmed', () => {
  const { walls: all } = connect([...box, [10, 0, 10, 12.05]]);
  assert.equal(all.length, 7);
  assert.ok(all.every((w) => Math.max(w.a.z, w.b.z) <= 12));
});
test('a tiny first piece hands its id to the rest of the wall', () => {
  const { floor, nextId } = connectWith([[0, 0, 0, 10], [-0.05, 5, 10, 5]], []);
  assert.deepEqual(ids(floor), ['w1', 'w100', 'w2']);
  assert.deepEqual(line(floor.walls[2]), [0, 5, 10, 5]);
  assert.equal(nextId, 101);
});
test('removing a tiny piece beside a corner leaves no gap', () => {
  const { walls: all } = connect([...box, [0.05, 0, 0.05, 6]]);
  assert.deepEqual(all.slice(0, 4).map(line), box);
  assert.deepEqual(line(all[4]), [0, 0, 0.05, 6]);
});
test('walls crossing at an angle split at the crossing', () => {
  const { walls: all } = connect([[0, 0, 10, 7], [0, 5, 9, 0]]);
  assert.equal(all.length, 4);
  const { b: crossing } = all[0];
  for (const value of [crossing.x, crossing.z]) assert.equal(value, Math.round(value * 1e6) / 1e6);
  assert.equal(all.filter((w) => [w.a, w.b].some((p) => p.x === crossing.x && p.z === crossing.z)).length, 4);
});
test('coordinates keep no float noise', () => {
  const { walls: [wall] } = connect([[0.1 + 0.2, -1e-9, 10, 0]]);
  assert.deepEqual(wall, { id: 'w1', a: { x: 0.3, z: 0 }, b: { x: 10, z: 0 } });
});

test('a door keeps its place and details when its wall is merged and reversed', () => {
  const result = connectWith([[0, 0, 10, 0], [20, 0, 10, 0]], [opening('o1', 'w2', 4, 'window', true)]);
  assert.deepEqual(result.floor.openings, [{ id: 'o1', wallId: 'w1', type: 'window', offset: 16, flip: false }]);
});
test('a door swings to the same side of the plan when its wall is reversed', () => {
  // A point 1 ft out from the opening: left of a-to-b on screen, or right when flipped.
  const swing = (floor, o) => {
    const wall = floor.walls.find((w) => w.id === o.wallId);
    const side = (o.flip ? -1 : 1) / wallLength(wall);
    const at = openingPoint(floor, o);
    return [at.x + (wall.b.z - wall.a.z) * side, at.z - (wall.b.x - wall.a.x) * side].map((v) => Math.round(v * 1e4) / 1e4 + 0);
  };
  const reversing = [[0, 0, 10, 0], [20, 0, 10, 0]];
  const angled = [[0, 0, 6, 8], [12, 16, 6, 8]];
  const copied = [[0, 0, 10, 0], [10, 0, 0, 0]];
  for (const lines of [reversing, angled, copied]) {
    for (const flip of [false, true]) {
      const before = { walls: walls(...lines), openings: [opening('o1', 'w2', 4, 'door', flip)] };
      const result = connectFloor(before, 3);
      assert.equal(result.floor.openings[0].wallId, 'w1');
      assert.equal(result.floor.openings[0].flip, !flip);
      assert.deepEqual(swing(result.floor, result.floor.openings[0]), swing(before, before.openings[0]));
      assertSettled(result);
    }
  }
  const same = connectWith([[0, 0, 10, 0], [10, 0, 20, 0]], [opening('o1', 'w2', 4, 'door', true)]).floor;
  assert.equal(same.openings[0].flip, true);
});
test('a door on a removed copy moves to the wall that stays', () => {
  const { floor } = connectWith([[0, 0, 10, 0], [10, 0, 0, 0]], [opening('o1', 'w2', 3)]);
  assert.deepEqual(floor.openings, [opening('o1', 'w1', 7, 'door', true)]);
});
test('a door on a new junction stays on its own wall', () => {
  const { floor } = connectWith([[10, 0, 10, 12], [0, 0, 20, 0]], [opening('o1', 'w2', 10)]);
  assert.deepEqual(openingPoint(floor, floor.openings[0]), { x: 8, z: 0 });
});
test('a door on a junction takes the second piece when only that has room', () => {
  const result = connectWith([[0, 0, 20, 0], [3, 0, 3, 8]], [opening('o1', 'w1', 3)]);
  const [door] = result.floor.openings;
  assert.equal(door.wallId, 'w100');
  assert.deepEqual(openingPoint(result.floor, door), { x: 5, z: 0 });
  assertSettled(result);
});
test('a door on a junction takes the first piece when both have room', () => {
  const { floor } = connectWith([[0, 0, 20, 0], [10, 0, 10, 8]], [opening('o1', 'w1', 10)]);
  assert.deepEqual(floor.openings, [opening('o1', 'w1', 8)]);
});
test('openings landing on one piece do not overlap', () => {
  const overlap = connectWith([[0, 0, 12, 0], [0, 0, 12, 0]], [opening('o1', 'w1', 5), opening('o2', 'w2', 5.5)]).floor;
  assert.deepEqual(overlap.openings.map((o) => o.offset), [5, 8]);
  const full = connectWith([[0, 0, 6, 0], [0, 0, 6, 0]], [opening('o1', 'w1', 3), opening('o2', 'w2', 3)]).floor;
  assert.deepEqual(full.openings.map((o) => o.id), ['o1']);
});
test('an opening that still fits stays put, whichever was created first', () => {
  const door = opening('o1', 'w1', 5.2);
  const window = opening('o2', 'w1', 9, 'window');
  for (const openings of [[door, window], [window, door]]) {
    const result = connectWith([[0, 0, 12, 0], [5, 0, 5, 8]], openings);
    const kept = result.floor.openings.find((o) => o.id === 'o2');
    assert.deepEqual(openingPoint(result.floor, kept), { x: 9, z: 0 });
    assertSettled(result);
  }
});
test('openings keep their order when a later one is seated first', () => {
  const { floor } = connectWith([[0, 0, 20, 0], [5, 0, 5, 8]], [opening('o1', 'w1', 5.2), opening('o2', 'w1', 12, 'window')]);
  assert.deepEqual(floor.openings.map((o) => [o.id, openingPoint(floor, o).x]), [['o1', 7], ['o2', 12]]);
});
test('an opening on an unknown wall is dropped', () => {
  assert.deepEqual(connectWith([[0, 0, 10, 0]], [opening('o1', 'w7', 5)]).floor.openings, []);
});

test('inputs are never changed', () => {
  const floor = { walls: walls(...box, [10, -1, 10, 12.004]), openings: [opening('o1', 'w1', 9)] };
  const before = structuredClone(floor);
  const { floor: after } = connectFloor(floor, 6);
  assert.deepEqual(floor, before);
  const given = new Set(floor.walls.flatMap((w) => [w, w.a, w.b]));
  assert.ok(after.walls.every((w) => ![w, w.a, w.b].some((part) => given.has(part))));
  assert.notEqual(after.openings[0], floor.openings[0]);
});
test('an empty floor stays empty', () => {
  assert.deepEqual(connectFloor({ walls: [], openings: [] }, 1), { floor: { walls: [], openings: [] }, nextId: 1 });
});
test('connecting a connected floor changes nothing', () => {
  assertSettled(connectWith([...box, [10, -2, 10, 12], [3, 1, 17, 9.3]], [opening('o1', 'w1', 9), opening('o2', 'w6', 5, 'window', true)]));
});
test('messy drawings settle, with every opening in place', () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let drawing = 0; drawing < 300; drawing += 1) {
    const step = [0.5, 0.07, 0.004, 1e-9][drawing % 4];
    const size = drawing % 8 < 4 ? 20 : 4;
    const value = () => Math.round((random() * size) / step) * step;
    const lines = Array.from({ length: 10 }, () => {
      const [x, z] = [value(), value()];
      const turn = random();
      return [x, z, turn < 0.35 ? x : value(), turn > 0.65 ? z : value()];
    });
    const openings = lines.map((_, i) => opening(`o${i}`, `w${i + 1}`, random() * 8, random() < 0.5 ? 'door' : 'window'));
    const result = connectWith(lines, openings);
    assertSettled(result);
    assertOpeningsFit(result.floor);
    assert.equal(new Set(ids(result.floor)).size, result.floor.walls.length);
    assert.ok(result.floor.walls.every((w) => wallLength(w) > 0.0999));
  }
});
test('walls count as joined exactly when joining them changes nothing', () => {
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  // Right at the distances where joining starts or stops, in millionths of a foot.
  const nudges = [0, 0, 0, 1, 9_998, 9_999, 10_000, 10_001, 10_002, 99_997, 99_998, 99_999, 100_000, 100_001];
  const value = () => Math.floor(random() * 4) * 5 + nudges[Math.floor(random() * nudges.length)] / 1e6;
  const counts = { joined: 0, unjoined: 0 };
  for (let drawing = 0; drawing < 4000; drawing += 1) {
    const lines = Array.from({ length: 1 + (drawing % 3) }, () => [value(), value(), value(), value()])
      .map((numbers) => numbers.map((number) => Math.round(number * 1e6) / 1e6));
    const floor = { walls: walls(...lines), openings: [] };
    const { floor: after } = connectFloor(floor, 100);
    const isSame = JSON.stringify(after) === JSON.stringify(floor);
    assert.equal(isConnected(floor.walls), isSame, JSON.stringify(lines));
    counts[isSame ? 'joined' : 'unjoined'] += 1;
  }
  assert.ok(counts.joined > 500 && counts.unjoined > 500, JSON.stringify(counts));
});
