import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addFloor, addRoom, addStairs, duplicateFloor, setRoof } from '../src/edits.js';
import { exampleHouse } from '../src/example.js';
import { buildHouse, disposeModel } from '../src/model/building.js';
import { cutFloor, separateLevels } from '../src/model/inspection.js';
import { close, firstHit, named, p, segments, top } from './model-helpers.js';

test('cutaway rejoins T junctions, keeps doors inside and switches near walls when turned', () => {
  const model = buildHouse(exampleHouse());
  const floor = model.getObjectByName('Floor 1');
  cutFloor(floor, p(-1, 1));
  const shell = floor.getObjectByName('Cutaway');
  assert.equal(floor.getObjectByName('Walls').visible, false);
  const visible = (name) => {
    const all = [];
    floor.traverseVisible((part) => { if (part.name === name) all.push(part); });
    return all;
  };
  assert.equal(visible('Handle').length, 2);
  assert.equal(visible('Window').length, 4);
  assert.ok(segments(shell).every(([a, b]) => !(a.z > 23 && b.z > 23 && Math.abs(a.x - b.x) > 1)));
  close(firstHit(shell, [14, 3, 30], [0, 0, -1]).point.z, 0.25);
  close(firstHit(shell, [-10, 3, 10], [1, 0, 0]).point.x, 19.75);
  cutFloor(floor, p(-1, 2));
  assert.equal(floor.getObjectByName('Cutaway'), shell);
  let disposed = 0;
  shell.traverse((part) => part.geometry.addEventListener('dispose', () => disposed++));
  cutFloor(floor, p(1, -1));
  assert.equal(disposed, 2);
  assert.equal(visible('Handle').length, 3);
  assert.equal(visible('Window').length, 3);
  close(firstHit(floor.getObjectByName('Cutaway'), [10, 3, -5], [0, 0, 1]).point.z, 23.75);
  disposeModel(model);
});

test('rotated rooms retain the same division and near opening cuts', () => {
  const house = exampleHouse();
  const rotate = ({ x, z }) => p(0.8 * x - 0.6 * z, 0.6 * x + 0.8 * z);
  for (const wall of house.floors[0].walls) {
    wall.a = rotate(wall.a);
    wall.b = rotate(wall.b);
  }
  const floor = buildHouse(house).getObjectByName('Floor 1');
  cutFloor(floor, rotate(p(-1, 1)));
  const shell = floor.getObjectByName('Cutaway');
  const start = rotate(p(-10, 10));
  close(firstHit(shell, [start.x, 3, start.z], [0.8, 0, 0.6]).distance, 29.75);
  assert.equal(named(floor, 'Door').filter((door) => door.visible).length, 2);
});

test('separation is absolute above varying heights, including stairs, terraces and roof', () => {
  let house = addRoom(exampleHouse(), 1, p(0, 0), p(20, 24));
  house = setRoof(addStairs(duplicateFloor(addFloor(house), 2), p(10, 12), 1), 'gable');
  house.floors[0].wallHeight = 12;
  house.floors[1].wallHeight = 10;
  const model = buildHouse(house);
  const roof = model.getObjectByName('Roof');
  assert.deepEqual([...new Set(roof.children.map((piece) => piece.userData.level))], [2, 0]);
  const flight = model.getObjectByName('Stairs 2');
  const initial = top(flight);
  assert.ok(Number.isFinite(initial));
  for (const gap of [12, 28, 0]) {
    separateLevels(model, gap);
    close(top(model.getObjectByName('Floor 3')), 33 + 2 * gap);
    close(top(flight), initial + gap);
    for (const piece of roof.children) close(piece.position.y, gap * piece.userData.level);
  }
});
