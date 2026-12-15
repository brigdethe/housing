import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapPoint } from '../src/snap.js';

const at = (x, z) => ({ x, z }), zero = at(0, 0);
const wall = (x1, z1, x2, z2) => ({ id: 'w1', a: at(x1, z1), b: at(x2, z2) });
const snap = (raw, walls = [], from = null) => { const { x, z, kind } = snapPoint(raw, walls, { tolerance: 1, from }); return [x, z, kind]; };

test('snap order and straightening', () => {
  assert.deepEqual(snap(at(3.2, 4.3)), [3, 4.5, 'grid']);
  assert.deepEqual(snap(at(10.2, .4), [], zero), [10, 0, 'grid']);
  assert.deepEqual(snap(at(10, 9.6), [], zero), [10, 10, 'grid']);
  assert.deepEqual(snap(at(10, 4.2), [], zero), [10, 4, 'grid']);
  assert.deepEqual(snap(at(11.6, .5), [wall(12, 0, 12, 10)]), [12, 0, 'end']);
  assert.deepEqual(snap(at(11.7, 3.3), [wall(12, -10, 12, 10)]), [12, 3.5, 'wall']);
  assert.deepEqual(snap(at(11.7, .5), [wall(12, -10, 12, 10)], zero), [12, 0, 'wall']);
});

test('results are plain rounded numbers, never -0', () => {
  const grid = snapPoint(at(-0.2, -0.1), [], { tolerance: 1 });
  assert.ok(Object.is(grid.x, 0) && Object.is(grid.z, 0));
  const angled = snapPoint(at(5.0000001, 5), [wall(0, 0, 3, 3), wall(4, 6, 6, 4)], { tolerance: 1 });
  assert.equal(angled.x, 5);
  assert.equal(angled.z, 5);
  const diagonal = snapPoint(at(-3.1, 2.9), [], { tolerance: 1, from: zero });
  assert.deepEqual([diagonal.x, diagonal.z], [-3, 3]);
});

test('rounding along a wall stays between its ends', () => {
  const tight = (raw, walls) => { const { x, z, kind } = snapPoint(raw, walls, { tolerance: 0.2 }); return [x, z, kind]; };
  const across = [wall(0.05, 0, 10.45, 0)];
  assert.deepEqual(tight(at(5.2, 0.18), across), [5, 0, 'wall']);
  assert.deepEqual(tight(at(10.3, 0.18), across), [10.45, 0, 'wall']);
  assert.deepEqual(tight(at(0.2, 0.18), across), [0.05, 0, 'wall']);
  const down = [wall(0, 10.45, 0, 0.05)];
  assert.deepEqual(tight(at(0.18, 5.2), down), [0, 5, 'wall']);
  assert.deepEqual(tight(at(0.18, 10.3), down), [0, 10.45, 'wall']);
  assert.deepEqual(tight(at(0.18, 0.2), down), [0, 0.05, 'wall']);
});

test('a straightened diagonal moves x and z by equal multiples of the grid', () => {
  assert.deepEqual(snap(at(3.2, 3.1), [], zero), [3, 3, 'grid']);
  assert.deepEqual(snap(at(3.4, 3.1), [], zero), [3.5, 3.5, 'grid']);
  assert.deepEqual(snap(at(7.3, -5.1), [], at(1, 1)), [7, -5, 'grid']);
  assert.deepEqual(snap(at(-3.2, -3.4), [], zero), [-3.5, -3.5, 'grid']);
  assert.deepEqual(snap(at(5.2, 0.8), [], at(1, 1)), [5, 1, 'grid']);
  assert.deepEqual(snap(at(1.2, -6.1), [], at(1, 1)), [1, -6, 'grid']);
});

test('only a line within 6 degrees of a step is straightened', () => {
  assert.deepEqual(snap(at(10, 1.05), [], zero), [10, 0, 'grid']);
  assert.deepEqual(snap(at(10, 1.06), [], zero), [10, 1, 'grid']);
  assert.deepEqual(snap(at(10, 2), [], zero), [10, 2, 'grid']);
  assert.deepEqual(snap(at(10, 8.1), [], zero), [9, 9, 'grid']);
  assert.deepEqual(snap(at(10, 8.09), [], zero), [10, 8, 'grid']);
});

test('the straight-line crossing needs the wall and the raw point within tolerance', () => {
  assert.deepEqual(snap(at(11.3, 0.6), [wall(12, -10, 12, 10)], zero), [12, 0, 'wall']);
  // The wall stops short of the straight line, so the normal wall position is used.
  const half = snapPoint(at(11.7, 0.9), [wall(12, 0.4, 12, 10)], { tolerance: 0.5, from: zero });
  assert.deepEqual([half.x, half.z, half.kind], [12, 1, 'wall']);
  // The crossing at (15, 0) is far from the raw point, so the nearest wall point is used.
  const [x, z, kind] = snap(at(11, 0.3), [wall(5, -1, 25, 1)], zero);
  assert.equal(kind, 'wall');
  assert.ok(x < 12 && Math.abs(z - (x - 15) / 10) < 1e-5);
});

test('a straightened diagonal lands where it crosses a wall', () => {
  assert.deepEqual(snap(at(11.8, 12.2), [wall(12, -10, 12, 20)], zero), [12, 12, 'wall']);
});

test('a wall end at the start point is ignored', () => {
  const walls = [wall(0, 0, 10, 0)];
  assert.deepEqual(snap(at(0.3, 0.2), walls, zero), [0.5, 0, 'wall']);
  assert.deepEqual(snap(at(0.3, 0.2), walls), [0, 0, 'end']);
  assert.deepEqual(snap(at(10.2, 0.2), walls, zero), [10, 0, 'end']);
});

test('ties go to the first wall end or wall in the array', () => {
  const first = { id: 'a', a: at(4, 0), b: at(4, 10) };
  const second = { id: 'b', a: at(6, 0), b: at(6, 10) };
  assert.deepEqual(snap(at(5, 0), [first, second]), [4, 0, 'end']);
  assert.deepEqual(snap(at(5, 0), [second, first]), [6, 0, 'end']);
  assert.deepEqual(snap(at(5, 5.2), [first, second]), [4, 5, 'wall']);
  assert.deepEqual(snap(at(5, 5.2), [second, first]), [6, 5, 'wall']);
});

test('snapping along an angled wall uses the nearest point', () => {
  const [x, z, kind] = snap(at(5, 4), [wall(0, 0, 10, 10)]);
  assert.equal(kind, 'wall');
  assert.ok(Math.abs(x - 4.5) < 1e-6 && Math.abs(z - 4.5) < 1e-6);
});

test('inputs are not changed', () => {
  const walls = [wall(0, 0, 10, 10), wall(12, -10, 12, 10)];
  const raw = at(11.7, 0.5);
  const from = at(0, 0);
  const copy = structuredClone({ walls, raw, from });
  for (const value of [...walls, ...walls.flatMap((w) => [w.a, w.b]), raw, from, walls]) Object.freeze(value);
  snapPoint(raw, walls, { tolerance: 1, from });
  assert.deepEqual({ walls, raw, from }, copy);
});
