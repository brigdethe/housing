import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHouse } from '../src/house.js';
import { addOpening, addRoom, addStairs, addWall, flipDoor, rotateStairs } from '../src/edits.js';
import { barPlace, labelPlace, partShapes, stripOf } from '../src/preview.js';
import { p } from './model-helpers.js';

test('a length sits beside its wall: above, or to the right of an upright one', () => {
  const canvas = { width: 800, height: 600 };
  const label = { width: 60, height: 24 };
  const at = (from, to) => labelPlace({ x: from[0], y: from[1] }, { x: to[0], y: to[1] }, 5, label, canvas);
  for (const ends of [[[200, 300], [400, 300]], [[400, 300], [200, 300]]]) assert.deepEqual(at(...ends), { x: 300, y: 275 });
  for (const ends of [[[300, 200], [300, 400]], [[300, 400], [300, 200]]]) assert.deepEqual(at(...ends), { x: 343, y: 300 });
  const slanted = at([200, 400], [400, 200]);
  assert.ok(slanted.x < 300 && slanted.y < 300);
});

test('a length stays on the canvas, beside the part of its wall that shows', () => {
  const canvas = { width: 800, height: 600 };
  const label = { width: 60, height: 24 };
  assert.deepEqual(labelPlace({ x: 600, y: 300 }, { x: 5000, y: 300 }, 5, label, canvas), { x: 700, y: 275 });
  assert.deepEqual(labelPlace({ x: 100, y: 2 }, { x: 300, y: 2 }, 5, label, canvas), { x: 200, y: 20 });
  assert.deepEqual(labelPlace({ x: 900, y: 700 }, { x: 950, y: 700 }, 5, label, canvas), { x: 762, y: 580 });
});

const near = (actual, expected) => {
  for (const [key, value] of Object.entries(expected)) {
    if (typeof value === 'number') assert.ok(Math.abs(actual[key] - value) < 1e-9, `${key}: ${actual[key]}, not ${value}`);
    else assert.deepEqual(actual[key], value, key);
  }
};

test('a wall is marked in the pieces its doors and windows leave, with those marked too', () => {
  let house = addWall(createHouse(), 0, p(0, 0), p(20, 0));
  house = addOpening(addOpening(house, 0, 'window', 'w1', 14), 0, 'door', 'w1', 5);
  const shapes = partShapes(house, { kind: 'wall', id: 'w1', floor: 0 });
  assert.deepEqual(shapes.map(({ type }) => type).sort(), ['door', 'wall', 'wall', 'wall', 'window']);
  // Walls run on by half their thickness at both ends.
  const spans = shapes.filter(({ type }) => type === 'wall').map(({ x, length }) => [x - length / 2, x + length / 2]);
  assert.deepEqual(spans, [[-0.25, 3.5], [6.5, 12], [16, 20.25]]);
});

test('marks of doors and stairs turn with them', () => {
  let house = addWall(createHouse(), 0, p(0, 10), p(0, 0));
  house = addStairs(addOpening(house, 0, 'door', 'w1', 4), p(5, 5));
  const [door, stairs] = [{ kind: 'opening', id: house.floors[0].openings[0].id, floor: 0 }, { kind: 'stairs', id: house.stairs[0].id, floor: 0 }];
  const [mark] = partShapes(house, door);
  near(mark, { type: 'door', x: 0, z: 6, angle: -Math.PI / 2 });
  // Flipping moves the hinge to the other end and the swing to the other side: half a turn.
  near(partShapes(flipDoor(house, 0, door.id), door)[0], { x: 0, z: 6, angle: Math.PI / 2 });
  near(partShapes(house, stairs)[0], { type: 'stairs', x: 5, z: 5, angle: 0 });
  near(partShapes(rotateStairs(house, stairs.id), stairs)[0], { x: 5, z: 5, angle: Math.PI / 2 });
});

test('a part that is gone has no marks', () => {
  const house = addRoom(createHouse(), 0, p(0, 0), p(9, 9));
  for (const kind of ['wall', 'opening', 'stairs']) {
    assert.deepEqual(partShapes(house, { kind, id: 'x9', floor: 0 }), []);
    assert.equal(stripOf(house, { kind, id: 'x9', floor: 0 }), null);
  }
});

// The corners of a thick line and whether a box centred on `at` touches it.
function touches(at, size, { from, to, half }) {
  for (let i = 0; i <= 200; i += 1) {
    const [x, y] = [from.x + ((to.x - from.x) * i) / 200, from.y + ((to.y - from.y) * i) / 200];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const [u, v] = [(to.x - from.x) / length, (to.y - from.y) / length];
    for (const aside of [-half, 0, half]) {
      const [px, py] = [x - v * aside, y + u * aside];
      if (Math.abs(px - at.x) < size.width / 2 && Math.abs(py - at.y) < size.height / 2) return true;
    }
  }
  return false;
}
const isInside = ({ x, y }, size, canvas) =>
  x - size.width / 2 >= 0 && x + size.width / 2 <= canvas.width && y - size.height / 2 >= 0 && y + size.height / 2 <= canvas.height;

test('the buttons sit beside the selection, on the canvas, wherever it is', () => {
  const size = { width: 170, height: 52 };
  for (const canvas of [{ width: 1280, height: 740 }, { width: 375, height: 600 }]) {
    const panel = { x: canvas.width / 2, y: canvas.height - 40, width: 340, height: 52 };
    for (let i = 0; i < 400; i += 1) {
      const random = (n, size) => (((i + 1) * n * 7919) % 1000) / 1000 * size;
      const angle = (i % 8) * Math.PI / 8;
      const from = { x: random(3, canvas.width), y: random(7, canvas.height) };
      const length = [20, 90, 300, 3000][i % 4];
      const strip = { from, to: { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length }, half: 8 };
      const at = barPlace(strip, size, canvas, [panel]);
      assert.ok(isInside(at, size, canvas), `${i} is on the canvas`);
      assert.ok(!touches(at, size, strip), `${i} leaves the part free`);
      const isOnPanel = Math.abs(at.x - panel.x) < (size.width + panel.width) / 2 && Math.abs(at.y - panel.y) < (size.height + panel.height) / 2;
      assert.ok(!isOnPanel, `${i} leaves the controls free`);
    }
  }
});

test('the buttons stay on the canvas when the selection fills it or is off it', () => {
  const [size, canvas] = [{ width: 170, height: 52 }, { width: 800, height: 600 }];
  for (const strip of [
    { from: { x: -500, y: 300 }, to: { x: 2000, y: 300 }, half: 900 },
    { from: { x: -900, y: -900 }, to: { x: -700, y: -900 }, half: 10 },
  ]) assert.ok(isInside(barPlace(strip, size, canvas, []), size, canvas));
});
