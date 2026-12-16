import { test } from 'node:test';
import assert from 'node:assert/strict';
import { align } from '../src/alignment.js';

test('equal spacing never extrapolates beyond the plan boundary', () => {
  for (const sign of [-1, 1]) {
    const anchors = [{ x: 0, z: 0 }];
    const points = [996, 998.1].map((x) => ({ kind: 'column', x: sign * x, z: 1 }));
    const at = { x: sign * 1000, z: 1 };
    const { result, intervals } = align({ points, anchors }, at, at, 0.36);
    assert.deepEqual(result, at);
    assert.deepEqual(intervals, []);
  }
});
