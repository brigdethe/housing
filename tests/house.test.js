import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOpeningSlot } from '../src/house.js';

const floor = (length, openings = []) => ({ walls: [{ id: 'w1', a: { x: 0, z: 0 }, b: { x: length, z: 0 } }], openings });
test('openings stay inside the wall', () => {
  assert.equal(findOpeningSlot(floor(10), 'w1', 'door', 1), 2);
  assert.equal(findOpeningSlot(floor(10), 'w1', 'door', 99), 8);
  assert.equal(findOpeningSlot(floor(3.9), 'w1', 'door', 2), null);
});
test('openings slide clear of each other', () => {
  const taken = [{ id: 'o1', wallId: 'w1', type: 'window', offset: 2.5, flip: false }];
  assert.equal(findOpeningSlot(floor(10, taken), 'w1', 'door', 3), 6);
  assert.equal(findOpeningSlot(floor(10, taken), 'w1', 'window', 3, 'o1'), 3);
});
test('equally near positions choose the lower one', () => {
  const taken = [{ id: 'o1', wallId: 'w1', type: 'door', offset: 10, flip: false }];
  assert.equal(findOpeningSlot(floor(20, taken), 'w1', 'door', 10), 7);
});
test('a fully blocked or unknown wall has no position', () => {
  const taken = [{ id: 'o1', wallId: 'w1', type: 'door', offset: 3, flip: false }];
  assert.equal(findOpeningSlot(floor(6, taken), 'w1', 'door', 3), null);
  assert.equal(findOpeningSlot(floor(10), 'w9', 'door', 5), null);
});
