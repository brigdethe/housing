import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHouse } from '../src/house.js';
import { addRoom, addWall, copyOutsideWalls, setRoof } from '../src/edits.js';
import { exampleHouse } from '../src/example.js';
import { describeRoof } from '../src/ui.js';

const p = (x, z) => ({ x, z });
const OPEN = 'Close the outside walls first';
const SHAPE = 'Sloped roofs need a rectangular house';
const lShape = () => addRoom(addRoom(createHouse(), 0, p(0, 0), p(20, 10)), 0, p(0, 10), p(8, 24));
const reasons = (house) => Object.values(describeRoof(house, 'both').choices).map(({ reason }) => reason);
const chosen = (house) => Object.entries(describeRoof(house, 'both').choices).filter(([, { isChosen }]) => isChosen).map(([name]) => name);

test('roofs that the house has no room for say why', () => {
  assert.deepEqual(reasons(exampleHouse()), [null, null, null, null]);
  assert.deepEqual(reasons(lShape()), [null, null, SHAPE, SHAPE]);
  assert.deepEqual(reasons(addWall(createHouse(), 0, p(0, 0), p(9, 0))), [null, OPEN, OPEN, OPEN]);
});

test('the saved roof stays chosen, and the menu says why another one or none shows', () => {
  assert.match(describeRoof(setRoof(exampleHouse(), 'gable'), 'both').note, /see inside/);
  assert.equal(describeRoof(exampleHouse(), 'both').note, '');
  const reshaped = setRoof(lShape(), 'gable');
  assert.deepEqual(chosen(reshaped), ['gable']);
  assert.match(describeRoof(reshaped, 'both').note, /flat roof.*rectangular/);
  const opened = setRoof(addWall(createHouse(), 0, p(0, 0), p(9, 0)), 'hip');
  assert.deepEqual(chosen(opened), ['hip']);
  assert.match(describeRoof(opened, 'both').note, /closed/);
  assert.deepEqual(chosen(createHouse()), ['none']);
  assert.equal(describeRoof(createHouse(), 'both').note, '');
});

test('with one floor showing, the menu says where the roof went', () => {
  const house = setRoof(copyOutsideWalls(exampleHouse()), 'hip');
  assert.match(describeRoof(house, '1').note, /both floors/i);
  assert.match(describeRoof(house, '2').note, /both floors/i);
  assert.equal(describeRoof(setRoof(house, 'none'), '1').note, '');
});
