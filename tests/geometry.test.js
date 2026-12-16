import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addFloor, addOpening, addRoom, addStairs, addWall, copyOutsideWalls, flipDoor, moveOpening, moveStairs, removePart, rotateStairs, setRoof } from '../src/edits.js';
import { exampleHouse } from '../src/example.js';
import { collisions, incomplete, newCollision, preferFlip, unfinishedStairs } from '../src/geometry.js';
import { createHouse } from '../src/house.js';
import { buildRoof } from '../src/model/roof.js';
import { parseHouse } from '../src/storage.js';
import { checkSupport } from '../src/support.js';
import { bottom, close, meshes, p } from './model-helpers.js';

const base = addRoom(createHouse(), 0, p(0, 0), p(24, 24));
const flight = addStairs(base, p(12, 12));
const ready = copyOutsideWalls(flight);
const gap = (h) => incomplete(checkSupport(h));
const landing = (h) => unfinishedStairs(checkSupport(h));
const clear = (h) => {
  assert.deepEqual(collisions(h), []);
  assert.equal(gap(h), undefined);
  assert.equal(landing(h), undefined);
};

test('a slab supports interior dividers, not protruding ends or a lone upper wall', () => {
  clear(exampleHouse());
  clear(addWall(createHouse(), 0, p(4, 9), p(20, 9)));
  const wall = addWall(addFloor(base), 1, p(4, 9), p(20, 9));
  assert.deepEqual(gap(wall).lines, [[p(4, 9), p(20, 9)]]);
  const part = addRoom(wall, 1, p(2, 2), p(14, 16));
  assert.deepEqual(gap(part).lines, [[p(14, 9), p(20, 9)]]);
  clear(addRoom(part, 1, p(14, 2), p(22, 16)));
});

test('stairs reserve wall thickness on both floors, in either edit order', () => {
  const wall = (h, f, x) => addWall(h, f, p(x, 4), p(x, 22));
  for (const floor of [0, 1]) {
    clear(wall(ready, floor, 10.25));
    for (const h of [wall(ready, floor, 10.4), addStairs(wall(copyOutsideWalls(addFloor(base)), floor, 10.4), p(12, 12))]) {
      assert.equal(collisions(h)[0].floor, floor);
    }
  }
  assert.ok(collisions(addStairs(base, p(1, 12))).length);
  assert.ok(collisions(rotateStairs(wall(ready, 1, 8), flight.stairs[0].id)).length);
});

test('every roof style asks for a closed destination and a clear uphill step', () => {
  for (const style of ['none', 'flat', 'hip', 'gable']) {
    const sketch = setRoof(flight, style);
    assert.equal(landing(sketch).floor, 1);
    assert.ok(landing(addRoom(sketch, 1, p(0, 0), p(8, 24))));
    assert.ok(landing(addRoom(sketch, 1, p(0, 5), p(24, 24))));
    clear(addRoom(sketch, 1, p(0, 4.5), p(24, 24)));
  }
  clear(copyOutsideWalls(addStairs(ready, p(12, 12), 1), 2));
  const turned = rotateStairs(ready, ready.stairs[0].id);
  assert.ok(landing(addWall(turned, 1, p(19, 10), p(19, 14))));
});

test('unfinished stairs are not a missing slab and do not hide one above', () => {
  assert.equal(gap(flight), undefined);
  const upper = addFloor(addRoom(flight, 1, p(0, 0), p(8, 24)));
  const lone = addWall(upper, 2, p(2, 4), p(2, 20));
  assert.equal(landing(lone).floor, 1);
  assert.equal(gap(lone).floor, 2);
});

test('same-floor flights can touch, but moving or rotating into a neighbour fails', () => {
  const pair = addStairs(ready, p(15, 12));
  clear(pair);
  assert.ok(collisions(moveStairs(pair, pair.stairs[1].id, p(14, 12))).length);
  assert.ok(collisions(rotateStairs(pair, pair.stairs[1].id)).length);
  assert.ok(collisions(addStairs(ready, p(13, 12))).length);
});

test('v1 plans retain conflicts and permit independent repairs', () => {
  const old = addStairs(addStairs(ready, p(13, 12)), p(14, 12));
  const loaded = parseHouse(JSON.stringify({ ...old, version: 1 }));
  assert.deepEqual(loaded, old);
  const less = removePart(loaded, { kind: 'stairs', id: loaded.stairs[1].id });
  assert.equal(collisions(less).length, 1);
  assert.equal(newCollision(collisions(old), collisions(less)), undefined);
  assert.ok(newCollision(collisions(less), collisions(old)));
});

test('the true door sector excludes the far square corner and includes translated diagonal walls', () => {
  for (const [c, s] of [[1, 0], [0.8, 0.6]]) {
    const at = (x, z) => p(100 + c * x - s * z, -70 + s * x + c * z);
    const host = addWall(createHouse(), 0, at(0, 0), at(24, 0));
    const partition = (h, x, z) => addWall(h, 0, at(x, z), at(x + 4, z));
    const place = (h) => addOpening(h, 0, 'door', 'w1', 12);
    clear(place(partition(host, 13.2, 2.8)));
    const blocked = place(partition(host, 11, 2));
    const { walls, openings } = blocked.floors[0];
    assert.ok(preferFlip(walls, walls[0], openings[0]));
    assert.ok(collisions(blocked).length);
    clear(flipDoor(blocked, 0, openings[0].id));
    clear(moveOpening(blocked, 0, openings[0].id, 'w1', 5));
    const both = partition(blocked, 10, -2);
    assert.ok(collisions(flipDoor(both, 0, openings[0].id)).length);
    assert.ok(collisions(partition(place(host), 11, 2)).length);
  }
});

test('neighbouring slopes separate on rotated axes and distant roofs retain full eaves', () => {
  for (const style of ['gable', 'hip']) for (const [c, s] of [[1, 0], [0.8, 0.6]]) {
    let h = createHouse();
    for (const start of [0, 26, 60]) {
      const points = [[start, 0], [start + 24, 0], [start + 24, 16], [start, 16]]
        .map(([x, z]) => p(c * x - s * z, s * x + c * z));
      points.forEach((a, i) => { h = addWall(h, 0, a, points[(i + 1) % 4]); });
    }
    const intervals = meshes(buildRoof(setRoof(h, style))).filter((m) => bottom(m) < 9).map((m) => {
      const pos = m.geometry.attributes.position;
      const xs = Array.from({ length: pos.count }, (_, i) => c * pos.getX(i) + s * pos.getZ(i));
      return [Math.min(...xs), Math.max(...xs)];
    }).sort(([a], [b]) => a - b);
    assert.equal(intervals.length, 3);
    assert.ok(intervals[0][1] <= intervals[1][0]);
    close(intervals[2][0], 58.75);
    close(intervals[2][1], 85.25);
  }
});
