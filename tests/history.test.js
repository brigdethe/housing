import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHouse } from '../src/house.js';
import { createHistory } from '../src/history.js';

const houses = (count) => Array.from({ length: count }, createHouse);
const state = ({ current, canUndo, canRedo }) => [current, canUndo, canRedo];
const assertState = (history, house, canUndo, canRedo) => {
  assert.ok(history.current === house);
  assert.deepEqual(state(history).slice(1), [canUndo, canRedo]);
};

test('undo then redo returns the same objects', () => {
  const [a, b, c] = houses(3);
  const history = createHistory(a);
  assertState(history, a, false, false);
  history.commit(b);
  history.commit(c);
  assertState(history, c, true, false);
  history.undo();
  assertState(history, b, true, true);
  history.undo();
  assertState(history, a, false, true);
  history.redo();
  history.redo();
  assertState(history, c, true, false);
});
test('undo and redo do nothing at either end', () => {
  const [a] = houses(1);
  const history = createHistory(a);
  history.undo();
  history.redo();
  assertState(history, a, false, false);
});
test('a commit after undo clears redo', () => {
  const [a, b, c] = houses(3);
  const history = createHistory(a);
  history.commit(b);
  history.undo();
  history.commit(c);
  assertState(history, c, true, false);
  history.undo();
  assertState(history, a, false, true);
});
test('committing the current house adds no step and keeps redo', () => {
  const [a, b] = houses(2);
  const history = createHistory(a);
  history.commit(a);
  assertState(history, a, false, false);
  history.commit(b);
  history.undo();
  history.commit(a);
  assertState(history, a, false, true);
});
test('reset clears both directions', () => {
  const [a, b, c, d] = houses(4);
  const history = createHistory(a);
  history.commit(b);
  history.commit(c);
  history.undo();
  history.reset(d);
  assertState(history, d, false, false);
});
test('only the last 200 steps are kept', () => {
  const all = houses(206);
  const history = createHistory(all[0]);
  all.slice(1).forEach((house) => history.commit(house));
  let steps = 0;
  while (history.canUndo) {
    history.undo();
    steps += 1;
  }
  assert.equal(steps, 200);
  assertState(history, all[5], false, true);
});
