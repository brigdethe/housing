import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITS, createHouse } from '../src/house.js';
import { addRoom, addWall } from '../src/edits.js';
import { createTools, formatFeet } from '../src/tools.js';

const p = (x, z) => ({ x, z });
const plain = ({ x, z }) => p(x, z);

test('lengths are shown in feet and inches', () => {
  assert.equal(formatFeet(20), `20' 0"`);
  assert.equal(formatFeet(12.5), `12' 6"`);
  assert.equal(formatFeet(11.999), `12' 0"`);
  assert.equal(formatFeet(0.5), `0' 6"`);
  assert.equal(formatFeet(Math.hypot(10, 10)), `14' 2"`);
});

test('the tools know nothing about Three.js', () => {
  assert.doesNotMatch(readFileSync(new URL('../src/tools.js', import.meta.url), 'utf8'), /three|view\.js|plan-marks/);
});

// A flat view at `scale` pixels per foot, with the plan's middle at the screen's corner.
function setUp({ house = createHouse(), tool = 'wall', floor = 0, scale = 20, lift = 0 } = {}) {
  const state = { house, floor, selection: null, tool };
  const seen = { commits: [], preview: null, lifts: [] };
  const view = {
    lift,
    pixelsPerFoot: scale,
    screenToPlan: (x, y) => p(x / scale, y / scale),
    animateLift: (to) => seen.lifts.push(to),
  };
  const tools = createTools({
    view,
    state,
    commit: (next) => { if (next !== state.house) { state.house = next; seen.commits.push(next); } },
    showPreview: (preview) => { seen.preview = preview; },
  });
  // Events at plan points, moved by a few pixels if asked.
  const event = (x, z, more = {}) => ({
    pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1,
    clientX: x * scale + (more.dx ?? 0), clientY: z * scale + (more.dy ?? 0), ...more,
  });
  return {
    state, seen, view, tools,
    down: (x, z, more) => tools.pointerDown(event(x, z, more)),
    move: (x, z, more) => tools.pointerMove(event(x, z, more)),
    up: (x, z, more) => tools.pointerUp(event(x, z, { buttons: 0, ...more })),
    walls: () => state.house.floors[floor].walls.map(({ a, b }) => [a, b]),
  };
}
const FINGER = { pointerType: 'touch', pointerId: 5 };
const SECOND = { pointerType: 'touch', pointerId: 6, isPrimary: false };
const PEN = { pointerType: 'pen', pointerId: 9 };

test('a wall starts and ends on the grid, and its preview says how long it is', () => {
  const { down, move, up, seen, walls } = setUp();
  down(0, 0, { dx: 3, dy: -4 });
  move(12.4, 0.1);
  assert.deepEqual(seen.preview.walls.map((ends) => ends.map(plain)), [[p(0, 0), p(12.5, 0)]]);
  const [{ from, to, text }] = seen.preview.lengths;
  assert.deepEqual([plain(from), plain(to), text], [p(0, 0), p(12.5, 0), `12' 6"`]);
  assert.equal(seen.commits.length, 0, 'nothing is drawn until the pointer is released');
  up(20.1, 0.1);
  assert.deepEqual(walls(), [[p(0, 0), p(20, 0)]]);
  assert.equal(seen.commits.length, 1);
  assert.deepEqual(seen.preview.walls, []);
});

test('both ends snap to walls that are there', () => {
  const house = addWall(addWall(createHouse(), 0, p(0.2, 0.3), p(0.2, 12.3)), 0, p(15.1, -5), p(15.1, 12));
  const { down, up, walls } = setUp({ house });
  // Within 10 pixels, or half a foot.
  down(0.5, 0.5);
  up(14.8, 0.4);
  const drawn = walls().find(([a, b]) => a.z === b.z);
  assert.deepEqual(drawn, [p(0.2, 0.3), p(15.1, 0.3)]);
});

test('fingers snap from further away than a mouse', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(0, 12));
  for (const [pointer, start] of [[{}, p(0.5, 12.5)], [FINGER, p(0, 12)]]) {
    const { down, move, seen } = setUp({ house });
    // About 14 pixels from the wall's end.
    down(0.5, 12.5, pointer);
    move(10, 12.5, pointer);
    assert.deepEqual(plain(seen.preview.walls[0][0]), start);
  }
});

test('walls on Floor 2 snap to Floor 1', () => {
  const house = addWall(createHouse(), 0, p(0.2, 0.2), p(9.7, 0.2));
  const { down, up, walls } = setUp({ house, floor: 1 });
  down(0, 0);
  up(9.9, 0);
  assert.deepEqual(walls(), [[p(0.2, 0.2), p(9.7, 0.2)]]);
});

test('a room shows both lengths and becomes four walls at once', () => {
  const { down, move, up, seen, walls } = setUp({ tool: 'room' });
  down(10, 12);
  move(-2, 3);
  assert.equal(seen.preview.walls.length, 4);
  assert.deepEqual(seen.preview.lengths.map(({ text }) => text), [`12' 0"`, `9' 0"`]);
  up(-2, 3);
  assert.equal(walls().length, 4);
  assert.equal(seen.commits.length, 1);
});

test('a click, or a drag back to its start, creates nothing even between close wall ends', () => {
  // Zoomed out, several wall ends are within reach of one click.
  const crowded = addWall(addWall(createHouse(), 0, p(0, 0), p(0, 12)), 0, p(1, 0.5), p(9, 0.5));
  for (const house of [createHouse(), crowded]) {
    for (const tool of ['wall', 'room']) {
      for (const way of [[], [p(14, 9)]]) {
        const { down, move, up, seen } = setUp({ house, tool, scale: 5 });
        down(0.3, 0.2);
        for (const { x, z } of way) move(x, z);
        up(0.3, 0.2, { dx: 2, dy: -1 });
        assert.equal(seen.commits.length, 0);
        assert.deepEqual(seen.preview.walls, []);
      }
    }
  }
});

test('a room with no width or depth creates nothing and shows no walls', () => {
  const { down, move, up, seen } = setUp({ tool: 'room' });
  for (const [x, z] of [[12, 0], [0, 12], [12, 0.5]]) {
    down(0, 0);
    move(x, z);
    assert.deepEqual(seen.preview.walls, []);
    up(x, z);
  }
  assert.equal(seen.commits.length, 0);
});

test('before pressing, a mouse or pen shows where it will land, and a finger does not', () => {
  const { move, seen, tools, view } = setUp({ house: addWall(createHouse(), 0, p(0, 0), p(9, 0)) });
  move(9.2, 0.2, { buttons: 0 });
  assert.deepEqual(seen.preview, { at: { ...p(9, 0), kind: 'end' }, walls: [], lengths: [] });
  move(4.1, 6.2, { ...PEN, buttons: 0 });
  assert.deepEqual(seen.preview.at, { ...p(4, 6), kind: 'grid' });
  move(4, 6, { buttons: 2 });
  assert.equal(seen.preview, null, 'not while panning');
  move(4, 6, { ...FINGER, buttons: 0 });
  assert.equal(seen.preview, null);
  move(4, 6, { buttons: 0 });
  tools.pointerLeave({ pointerId: 1 });
  assert.equal(seen.preview, null);
  view.lift = 1;
  move(4, 6, { buttons: 0 });
  assert.equal(seen.preview, null, 'not in 3D');
});

test('after a wall is drawn, the mouse still shows where it will land', () => {
  const { down, up, seen } = setUp();
  down(0, 0);
  up(9, 0);
  assert.deepEqual(seen.preview.at, { ...p(9, 0), kind: 'end' });
  down(0, 5, FINGER);
  up(9, 5, FINGER);
  assert.equal(seen.preview, null);
});

test('cancelling leaves nothing behind, says whether it stopped a drag, and the next drag works', () => {
  for (const stop of [
    ({ tools }) => assert.equal(tools.cancel(), true),
    ({ tools }) => tools.pointerCancel({ pointerId: 5 }),
    ({ tools }) => tools.setTool('wall'),
    ({ down }) => down(5, 5, SECOND),
  ]) {
    const run = setUp();
    run.down(0, 0, FINGER);
    run.move(9, 0, FINGER);
    stop(run);
    assert.equal(run.seen.preview, null);
    assert.equal(run.tools.cancel(), false);
    run.move(12, 0, FINGER);
    run.up(12, 0, FINGER);
    assert.equal(run.seen.commits.length, 0);
    run.down(0, 0, FINGER);
    run.up(7, 0, FINGER);
    assert.deepEqual(run.walls(), [[p(0, 0), p(7, 0)]]);
  }
});

test('another pointer ending does not end the drag', () => {
  const { down, up, tools, seen, walls } = setUp();
  down(0, 0, PEN);
  tools.pointerCancel({ pointerId: 5 });
  up(3, 3, FINGER);
  assert.equal(seen.commits.length, 0);
  up(8, 0, PEN);
  assert.deepEqual(walls(), [[p(0, 0), p(8, 0)]]);
});

test('a resting palm does not stop a pen, and a pen takes over from a palm', () => {
  const { down, move, up, walls } = setUp();
  down(30, 30, FINGER);
  move(31, 30, FINGER);
  down(0, 0, PEN);
  move(40, 40, FINGER);
  down(32, 32, SECOND);
  move(6, 0, PEN);
  up(8, 0, PEN);
  up(40, 40, FINGER);
  assert.deepEqual(walls(), [[p(0, 0), p(8, 0)]]);
});

test('after Escape a palm draws nothing until the pen or mouse is released', () => {
  for (const held of [PEN, {}]) {
    const { down, move, up, tools, seen, walls } = setUp();
    down(0, 0, held);
    move(5, 0, held);
    tools.cancel();
    down(20, 20, FINGER);
    move(30, 20, FINGER);
    up(30, 20, FINGER);
    assert.equal(seen.commits.length, 0);
    up(6, 0, held);
    down(20, 20, FINGER);
    up(30, 20, FINGER);
    assert.deepEqual(walls(), [[p(20, 20), p(30, 20)]]);
  }
});

test('a pen or mouse that went away without being released does not block fingers', () => {
  for (const leave of [
    ({ tools }) => tools.pointerCancel({ pointerId: 1 }),
    ({ tools }) => tools.pointerLeave({ pointerId: 1 }),
    ({ move }) => move(9, 9, { buttons: 0 }),
  ]) {
    const run = setUp();
    run.down(0, 0, { button: 1, buttons: 4 });
    leave(run);
    run.down(20, 20, FINGER);
    run.up(30, 20, FINGER);
    assert.equal(run.walls().length, 1);
  }
});

test('only the main button draws, only when flat', () => {
  for (const [options, more] of [[{}, { button: 2 }], [{}, { button: 1 }], [{ lift: 0.2 }, {}], [{ tool: 'select' }, {}]]) {
    const { down, up, seen } = setUp(options);
    down(0, 0, more);
    up(9, 0, more);
    assert.equal(seen.commits.length, 0);
  }
});

test('choosing a drawing tool lowers the house, and choosing another does not', () => {
  const { tools, state, seen } = setUp({ lift: 1 });
  tools.setTool('room');
  assert.equal(state.tool, 'room');
  assert.deepEqual(seen.lifts, [0]);
  tools.setTool('select');
  assert.equal(state.tool, 'select');
  assert.deepEqual(seen.lifts, [0]);
});

test('a drag past the edge of the largest plan stops at the edge', () => {
  const { down, up, walls } = setUp();
  down(LIMITS.reach - 9, 0);
  up(LIMITS.reach + 40, 0);
  assert.deepEqual(walls(), [[p(LIMITS.reach - 9, 0), p(LIMITS.reach, 0)]]);
});

test('dragging over a house never changes it until the pointer is released', () => {
  const house = addRoom(createHouse(), 0, p(0, 0), p(20, 12));
  const { state, down, move, seen } = setUp({ house });
  down(10, 0);
  for (let z = 0; z <= 12; z += 0.1) move(10, z);
  assert.equal(state.house, house);
  assert.equal(seen.commits.length, 0);
});
