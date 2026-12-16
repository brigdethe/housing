import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { addBalcony, addColumn, addFloor, addOpening, addRoom, addStairs, addWall, moveRoom, toggleBearing } from '../src/edits.js';
import { createHouse, doorLines } from '../src/house.js';
import { buildHouse, disposeModel } from '../src/model/building.js';
import { renameRoom, spaces } from '../src/spaces.js';
import { HouseFileError, parseHouse, serializeHouse } from '../src/storage.js';
import { contents, toggleMember, transform } from '../src/transforms.js';

const p = (x, z) => ({ x, z });
const room = (house, floor = 0) => ({ kind: 'room', floor, id: spaces(house.floors[floor])[0].id });
const box = addRoom(createHouse(), 0, p(-15, -11), p(15, 11));
let sample = addOpening(box, 0, 'door', 'w1', 6);
sample = addOpening(sample, 0, 'window', 'w2', 8);
sample = addColumn(addStairs(sample, p(6, 0)), 0, p(-8, 5));
sample = renameRoom(toggleBearing(sample, 0, 'w3'), 0, room(sample).id, 'Studio');

function points(house) {
  const floor = house.floors[0];
  const model = buildHouse(house);
  const hardware = ['Hinge', 'Handle'].map((name) => model.getObjectByName(name).getWorldPosition(new Vector3()));
  disposeModel(model);
  return [...hardware, ...doorLines(floor.walls[0], floor.openings[0]).flat(), ...house.stairs, ...floor.columns];
}

test('a room mirrors all swing points and actual 3D hardware, survives save, and turns four times', () => {
  const part = room(sample);
  for (const action of ['mirror', 'rotate']) {
    const next = transform(sample, part, action);
    assert.deepEqual(parseHouse(serializeHouse(next)), next);
    const expected = points(sample).map(({ x, z }) => action === 'mirror' ? p(-x, z) : p(-z, x));
    points(next).forEach(({ x, z }, i) => assert.ok(Math.hypot(x - expected[i].x, z - expected[i].z) < 1e-6));
    assert.equal(next.stairs[0].turn, action === 'mirror' ? 0 : 1);
    let back = next;
    for (let i = 1; i < (action === 'mirror' ? 2 : 4); i++) back = transform(back, part, action);
    assert.deepEqual(back, sample);
  }
  const bad = structuredClone(sample);
  bad.floors[0].openings[0].mirrored = 1;
  assert.throws(() => parseHouse(serializeHouse(bad)), HouseFileError);
});

test('overlapping selections paste one set of members with new IDs and mapped room name', () => {
  const group = toggleMember(room(sample), { kind: 'wall', floor: 0, id: 'w1' });
  const next = transform(sample, group, 'paste', { floor: 1, at: p(0, 0) });
  assert.deepEqual(parseHouse(serializeHouse(next)), next);
  const upper = next.floors[1];
  assert.equal(upper.walls.length, 4);
  assert.equal(upper.walls[2].bearing, true);
  assert.equal(upper.openings.length, 2);
  assert.equal(upper.openings[0].wallId, upper.walls[0].id);
  assert.equal(spaces(upper)[0].name, 'Studio');
  assert.equal(next.floors.length, 3);
  assert.equal(next.stairs[1].floor, 1);
  assert.equal(transform(sample, group, 'paste', { floor: 0, at: p(0, 0) }), sample);
  assert.equal(transform(sample, group, 'move', { dx: 999 }), sample);
});

test('a single window pastes independently on a differently oriented wall', () => {
  const part = { kind: 'opening', id: sample.floors[0].openings[1].id, floor: 0 };
  const next = transform(sample, part, 'paste', { floor: 0, at: p(3, 11), wallId: 'w3' });
  const copy = next.floors[0].openings.at(-1);
  assert.equal(copy.type, 'window');
  assert.equal(copy.wallId, 'w3');
  assert.notEqual(copy.id, part.id);
});

test('an outer room excludes a nested boundary and deletion preserves a shared wall', () => {
  const nested = addRoom(box, 0, p(-10, -4), p(-4, 4));
  assert.deepEqual(contents(nested, room(nested)).walls, box.floors[0].walls);
  const adjacent = addRoom(box, 0, p(15, -11), p(25, 11));
  const after = transform(adjacent, room(adjacent), 'delete');
  assert.deepEqual(spaces(after.floors[0]).map((r) => r.area), [220]);
});

test('an attached balcony follows a split host during a room drag and a mirror', () => {
  let house = addRoom(addFloor(box), 1, p(-10, -6), p(10, 6));
  house = addWall(house, 1, p(0, 6), p(0, 4));
  house = addBalcony(house, 1, p(-5, 6), p(2, 9));
  const part = room(house, 1);
  assert.equal(contents(house, part).balconies.length, 1);
  assert.deepEqual(moveRoom(house, 1, part.id, 1, 1).floors[1].balconies[0].a, p(-4, 7));
  assert.deepEqual(transform(house, part, 'mirror').floors[1].balconies[0].a, p(-2, 6));
});

test('delete refuses the entire selection when a surrounded room would survive', () => {
  let grid = createHouse();
  for (let i = 0; i <= 60; i += 20) {
    grid = addWall(grid, 0, p(i, 0), p(i, 60));
    grid = addWall(grid, 0, p(0, i), p(60, i));
  }
  grid = addColumn(addColumn(addStairs(grid, p(26, 30)), 0, p(35, 35)), 0, p(10, 10));
  const centre = spaces(grid.floors[0]).find((r) => r.box.origin.x === 20 && r.box.origin.z === 20);
  const selection = { kind: 'room', floor: 0, id: centre.id };
  const other = { kind: 'column', floor: 0, id: grid.floors[0].columns[1].id };
  assert.equal(transform(grid, selection, 'delete'), grid);
  assert.equal(transform(grid, toggleMember(selection, other), 'delete'), grid);
  const wall = { kind: 'wall', floor: 0, id: centre.wallIds[0] };
  const removed = transform(grid, toggleMember(selection, wall), 'delete');
  assert.equal(spaces(removed.floors[0]).length, 8);
  assert.equal(removed.stairs.length, 0);
  assert.deepEqual(removed.floors[0].columns, [grid.floors[0].columns[1]]);
});
