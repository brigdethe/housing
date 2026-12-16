import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWalk } from '../src/walk.js';
import { addRoom, addStairs, duplicateFloor, rotateStairs, setConstruction } from '../src/edits.js';
import { createHouse, UPHILL, elevations, step } from '../src/house.js';
import { exampleHouse } from '../src/example.js';

const at = (x, z, floor = 0, y = 0) => ({ x, z, floor, y });

test('a fast walk passes doors, stops at windows, columns and walls and slides along diagonals', () => {
  const house = exampleHouse();
  house.floors[0].columns = [{ x: 10, z: 10 }];
  const { move } = createWalk(house);
  assert.ok(move(at(14, 14), 0, 40).z > 50);
  assert.ok(move(at(6, 14), 0, 40).z < 24);
  assert.ok(move(at(10, 14), 0, -40).z > 11);
  assert.ok(move(at(18, 6), 10, 0).x > 27);
  assert.ok(move(at(18, 9), 10, 0).x < 20);
  const single = createHouse();
  single.floors[0].walls.push({ id: 1, a: at(-20, -20), b: at(20, 20) });
  const end = createWalk(single).move(at(0, -4), 0, 14);
  assert.ok(end.x > 4 && end.z < end.x - 1);
});

test('stacked stairs work from either end at every orientation with custom rises', () => {
  for (const [turn, direction] of UPHILL.entries()) {
    let h = addRoom(createHouse(), 0, at(-14, -14), at(14, 14));
    for (let i = 0; i < 2; i++) {
      h = setConstruction(h, i, { wallHeight: 8 + i * 5 });
      h = addStairs(h, at(0, 0), i);
      for (let t = 0; t < turn; t++) h = rotateStairs(h, h.stairs.at(-1).id);
      h = duplicateFloor(h, i + 1);
    }
    const levels = elevations(h);
    const { start, move } = createWalk(h);
    for (let i = 0; i < 2; i++) {
      assert.equal(start(i).y, levels[i]);
      const p = { ...step(at(0, 0), direction, -8, 0), floor: i, y: levels[i] };
      const top = move(p, direction.x * 16, direction.z * 16);
      assert.equal(top.y, levels[i + 1]);
      assert.equal(move(top, direction.x * -16, direction.z * -16).y, levels[i]);
      const beside = { ...top, ...step(at(0, 0), direction, -3, 4) };
      const blocked = move(beside, direction.z * 8, -direction.x * 8);
      assert.ok(Math.hypot(blocked.x - beside.x, blocked.z - beside.z) < 2.5);
    }
  }
});

test('upper doors require a deck and its rails limit travel', () => {
  const h = exampleHouse();
  h.floors[1] = structuredClone(h.floors[0]);
  const p = at(14, 20, 1, 10);
  assert.ok(createWalk(h).move(p, 0, 18).z < 24);
  h.floors[1].balconies = [{ a: at(10, 24), b: at(18, 30) }];
  const { move } = createWalk(h);
  const outside = move(p, 0, 18);
  assert.ok(outside.z > 27 && outside.z < 29.25);
  assert.ok(move(outside, -20, 0).x > 10.75);
});

test('low soffits stop the head under a stair and between staggered flights', () => {
  const h = duplicateFloor(addStairs(addRoom(createHouse(), 0, at(-14, -14), at(14, 14)), at(0, 0)), 1);
  const under = createWalk(h).move(at(0, -9), 0, 12);
  assert.ok(under.z > -6 && under.z < -1 && under.y === 0);
  const stacked = duplicateFloor(addStairs(h, at(0, -6), 1), 2);
  assert.equal(stacked.stairs.length, 2);
  const end = createWalk(stacked).move(at(0, 10), 0, -20);
  assert.ok(end.y > 0 && end.y < 6);
});
