import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelPlace } from '../src/preview.js';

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
