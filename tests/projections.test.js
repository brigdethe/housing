import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3 } from 'three';
import { createHouse } from '../src/house.js';
import {
  addBalcony, addColumn, addFloor, addOpening, flipDoor, addRoom, addStairs, addWall, copyOutsideWalls, duplicateFloor,
  moveAccessory, moveRoom, moveWall, removePart, setConstruction, toggleBearing,
} from '../src/edits.js';
import { collisions, preferFlip } from '../src/geometry.js';
import { buildHouse, disposeModel } from '../src/model/building.js';
import { spaces } from '../src/spaces.js';
import { parseHouse, serializeHouse } from '../src/storage.js';
import { checkSupport, newProblem } from '../src/support.js';

const p = (x, z) => ({ x, z });
const box = addRoom(createHouse(), 0, p(0, 0), p(12, 10));
const edge = (wall) => wall.a.z === 10 && wall.b.z === 10;
const baseId = box.floors[0].walls.find(edge).id;
const marked = toggleBearing(box, 0, baseId);
const upper = (house) => copyOutsideWalls(addFloor(house), house.floors.length);
const room = (house, depth = 3) => addRoom(upper(house), 1, p(2, 10), p(10, 10 + depth));
const valid = (house) => !checkSupport(house).some((level) => level.invalid) && !collisions(house).length;
const issue = (before, after) => {
  const old = checkSupport(before);
  return newProblem(old, checkSupport(after, old));
};
const read = (house) => parseHouse(serializeHouse(house));

test('only the marked span projects, including after a split, partial demotion and join', () => {
  const split = addWall(marked, 0, p(6, 0), p(6, 10));
  assert.equal(split.floors[0].walls.filter((w) => w.bearing).length, 2);
  assert.equal(duplicateFloor(addFloor(split), 1).floors[1].walls.filter((w) => w.bearing).length, 2);
  const half = toggleBearing(split, 0, baseId);
  const divider = half.floors[0].walls.find((w) => w.a.x === 6 && w.b.x === 6);
  const joined = removePart(half, { floor: 0, id: divider.id, kind: 'wall' });
  assert.deepEqual(read(joined), joined);
  assert.equal(joined.floors[0].walls.filter(edge).length, 2);
  assert.ok(!valid(room(joined)));
  assert.ok(valid(room(marked)));
  assert.ok(!valid(room(marked, 3.5)));
  assert.ok(!valid(addRoom(upper(marked), 1, p(2, 11), p(8, 13))));
  const pair = room(marked);
  assert.ok(issue(pair, toggleBearing(pair, 0, baseId)));
  assert.ok(issue(pair, moveWall(pair, 0, baseId, 0, -1)));
  assert.ok(issue(pair, removePart(pair, { kind: 'wall', floor: 0, id: baseId })));
});

test('column spans cannot leap a gap in a projected room or wall', () => {
  const two = (x) => addColumn(addColumn(box, 0, p(4, 14)), 0, p(x, 14));
  assert.ok(valid(room(two(8), 4)));
  assert.ok(!valid(room(two(8.5), 4)));
  assert.ok(!valid(addWall(upper(two(8.5)), 1, p(2, 14), p(10, 14))));
  const elevated = room(two(8), 4);
  const part = { kind: 'column', floor: 0, id: elevated.floors[0].columns[0].id };
  assert.ok(issue(elevated, removePart(elevated, part)));
  assert.ok(issue(elevated, moveAccessory(elevated, part, 1, 0)));
});

test('columns move inside rooms and avoid walls, flights and their openings', () => {
  const house = addColumn(box, 0, p(3, 5));
  const moved = moveRoom(house, 0, spaces(house.floors[0])[0].id, 2, 0);
  assert.equal(moved.floors[0].columns[0].x, 5);
  assert.ok(!valid(addColumn(house, 0, p(3.5, 5))));
  assert.ok(!valid(addWall(house, 0, p(3, 0), p(3, 10))));
  const stairs = addStairs(createHouse(), p(0, 0));
  for (const floor of [0, 1]) assert.ok(collisions(addColumn(stairs, floor, p(0, 0))).length);
});

test('stacked exterior columns continue through the slab and depend on their support down to grade', () => {
  const point = p(4, 14);
  const pair = upper(addColumn(box, 0, point));
  assert.ok(!valid(addColumn(pair, 1, p(4.5, 14))));
  const stack = addColumn(pair, 1, point);
  const top = addRoom(upper(stack), 2, p(2, 10), p(6, 14));
  assert.ok(valid(top));
  assert.ok(issue(top, removePart(top, { floor: 0, kind: 'column', id: pair.floors[0].columns[0].id })));
  const model = buildHouse(top);
  const bounds = new Box3().setFromObject(model.getObjectByName('Column base'));
  assert.deepEqual([bounds.min.y, bounds.max.y], [9, 10]);
  disposeModel(model);
});

test('balconies need an attachment and full support, add no rooms and never extend support', () => {
  const pair = upper(marked);
  const deck = addBalcony(pair, 1, p(2, 10), p(8, 13));
  assert.ok(valid(deck));
  assert.deepEqual(read(deck), deck);
  assert.equal(spaces(deck.floors[1]).length, 1);
  assert.ok(!valid(addBalcony(pair, 1, p(2, 11), p(8, 13))));
  assert.ok(!valid(addBalcony(pair, 1, p(2, 10), p(8, 14))));
  assert.ok(!valid(addBalcony(deck, 1, p(3, 10), p(9, 13))));
  assert.ok(!valid(addRoom(addFloor(deck), 2, p(3, 8), p(7, 12))));
  assert.ok(!valid(removePart(deck, { kind: 'wall', floor: 1, id: pair.floors[1].walls.find(edge).id })));
  const model = buildHouse(setConstruction(deck, 0, { wallHeight: 11 }));
  const slab = new Box3().setFromObject(model.getObjectByName('Balcony'));
  assert.deepEqual([slab.min.y, slab.max.y], [11, 12]);
  assert.equal(model.getObjectByName('Floor 2').children.filter((c) => c.name === 'Rail').length, 3);
  disposeModel(model);
});

test('door swings clear the actual balcony rails in both placement orders and after Flip', () => {
  const pair = upper(marked);
  const floor = pair.floors[1];
  const host = floor.walls.find(edge);
  // Draw the host left to right so the default swing opens onto the deck.
  if (host.a.x > host.b.x) [host.a, host.b] = [host.b, host.a];
  const place = (house) => addOpening(house, 1, 'door', host.id, 6);
  const deck = (house, depth = 2) => addBalcony(house, 1, p(2, 10), p(10, 10 + depth));
  for (const both of [place(deck(pair)), deck(place(pair))]) {
    const { walls, openings: [door], balconies } = both.floors[1];
    assert.ok(preferFlip(walls, walls.find(edge), door, undefined, [], balconies));
    assert.match(collisions(both)[0].message, /Door swing/);
    const flipped = flipDoor(both, 1, door.id);
    assert.ok(valid(flipped));
    assert.match(collisions(flipDoor(flipped, 1, door.id))[0].message, /Door swing/);
  }
  assert.equal(collisions(place(deck(pair, 3.05))).length, 1);
  assert.equal(collisions(place(deck(pair, 3.07))).length, 0);
  const model = buildHouse(deck(pair));
  const rail = model.getObjectByName('Floor 2').children.find((c) => c.name === 'Rail' && c.position.z === 12);
  const bounds = new Box3().setFromObject(rail);
  assert.deepEqual([bounds.min.x, bounds.max.x, rail.position.y], [2, 10, 13]);
  assert.ok(Math.abs(bounds.min.z - 11.94) < 1e-6 && Math.abs(bounds.max.z - 12.06) < 1e-6);
  disposeModel(model);
});

test('fitted walls must clear the rail in both placement orders, including thick walls', () => {
  const pair = upper(marked);
  const deck = (house) => addBalcony(house, 1, p(2, 10), p(8, 13));
  for (const thickness of [0.5, 1]) {
    const base = setConstruction(pair, 1, { wallThickness: thickness });
    for (const offset of [0, thickness / 2 - 0.05, thickness / 2, thickness / 2 + 0.05]) {
      const wall = (house) => addWall(house, 1, p(2, 13 + offset), p(8, 13 + offset));
      for (const both of [wall(deck(base)), deck(wall(base))]) {
        assert.equal(Boolean(collisions(both).length), offset < thickness / 2);
      }
    }
  }
  const divided = addWall(pair, 1, p(5, 0), p(5, 10));
  assert.ok(valid(deck(divided)), 'a host split by a divider stays accessible');
  assert.ok(valid(addBalcony(divided, 1, p(0, 10), p(12, 13))), 'host corners may join the deck');
  assert.ok(collisions(addWall(deck(pair), 1, p(2, 10), p(2, 13))).length, 'a side rail is protected');
});

test('legacy data needs no migration and malformed optional fields fail parsing', () => {
  assert.deepEqual(read(box), box);
  const bad = (data) => ({ ...box, floors: [{ ...box.floors[0], ...data }] });
  assert.throws(() => read(bad({ columns: [{ id: 'c5', x: 3 }] })));
  assert.throws(() => read(bad({ balconies: [{ id: 'b5', a: p(1, 1), b: p(1, 4) }] })));
  assert.throws(() => read(bad({ walls: box.floors[0].walls.map((w) => ({ ...w, bearing: 1 })) })));
});
