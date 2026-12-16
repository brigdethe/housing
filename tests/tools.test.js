import { addFloor } from '../src/edits.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITS, createHouse, stairFootprint } from '../src/house.js';
import { addOpening, addRoom, addStairs, addWall, copyOutsideWalls, moveWall, removePart, rotateStairs } from '../src/edits.js';
import { exampleHouse } from '../src/example.js';
import { keepPart, pickPart } from '../src/pick.js';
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
  const seen = { commits: [], preview: null, lifts: [], selections: 0, misses: [], overlaps: [], invalid: [], clicksIn3D: 0 };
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
    showPreview: (preview, isPressed = false) => Object.assign(seen, { preview, isPressed }),
    showSelection: () => { seen.selections += 1; },
    onMiss: (type, isOnWall) => seen.misses.push([type, isOnWall]),
    onInvalid: (text) => seen.invalid.push(text),
    onOverlap: (flight) => seen.overlaps.push(flight),
    onClickIn3D: () => { seen.clicksIn3D += 1; },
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
  for (const [pointer, start] of [[{}, p(0, 13)], [FINGER, p(0, 12)]]) {
    const { down, move, seen } = setUp({ house });
    // 16 pixels from the wall's end. Any closer, the two walls would look joined.
    down(0, 12.8, pointer);
    move(10, 12.8, pointer);
    assert.deepEqual(plain(seen.preview.walls[0][0]), start);
  }
});

test('walls on Floor 2 snap to Floor 1', () => {
  const house = addWall(addFloor(createHouse()), 0, p(0.2, 0.2), p(9.7, 0.2));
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
  for (const [options, more] of [[{}, { button: 2 }], [{}, { button: 1 }], [{ lift: 0.2 }, {}], [{ tool: 'paint' }, {}]]) {
    const { down, up, seen } = setUp(options);
    down(0, 0, more);
    up(9, 0, more);
    assert.equal(seen.commits.length, 0);
  }
});

test('choosing a drawing tool lowers the house, and an unknown one does not', () => {
  const { tools, state, seen } = setUp({ lift: 1 });
  tools.setTool('room');
  assert.equal(state.tool, 'room');
  assert.deepEqual(seen.lifts, [0]);
  tools.setTool('paint');
  assert.deepEqual(seen.lifts, [0]);
});

test('a click in 3D is reported, and a drag, a pinch or another button is not', () => {
  const { tools, down, move, up, seen } = setUp({ lift: 1 });
  down(5, 5);
  move(5, 5, { dx: 2 });
  up(5, 5, { dx: 2 });
  assert.equal(seen.clicksIn3D, 1);
  down(5, 5, FINGER);
  up(5, 5, FINGER);
  assert.equal(seen.clicksIn3D, 2);
  for (const run of [
    () => { down(5, 5); move(9, 5); move(5, 5); up(5, 5); },
    () => { down(5, 5, FINGER); down(8, 5, SECOND); up(8, 5, SECOND); up(5, 5, FINGER); },
    () => { down(5, 5, { button: 2 }); up(5, 5, { button: 2 }); },
    () => { down(5, 5); tools.pointerCancel({ pointerId: 1 }); up(5, 5); },
  ]) run();
  assert.equal(seen.clicksIn3D, 2);
  assert.equal(seen.commits.length, 0);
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

// A 10 x 12 ft room with a door in the top wall, a window in the left one and stairs inside.
// The walls run clockwise from the top left corner.
function furnished() {
  let house = addRoom(createHouse(), 0, p(0, 0), p(10, 12));
  const [top, , , left] = house.floors[0].walls;
  house = addOpening(house, 0, 'door', top.id, 5);
  house = addOpening(house, 0, 'window', left.id, 6);
  return addStairs(house, p(7, 8));
}
const wallIds = (house) => house.floors[0].walls.map(({ id }) => id);
const [DOOR, WINDOW] = furnished().floors[0].openings.map(({ id }) => id);
const [FLIGHT] = furnished().stairs.map(({ id }) => id);
const [TOP, RIGHT, BOTTOM, LEFT] = wallIds(furnished());
const wallAt = (id, floor = 0) => ({ kind: 'wall', id, floor });
const openingAt = (id) => ({ kind: 'opening', id, floor: 0 });
const stairsAt = (id) => ({ kind: 'stairs', id, floor: 0 });

test('picking prefers a wall end, then an opening, stairs and a wall, and finds nothing in empty space', () => {
  let house = furnished();
  const pick = (x, z, tolerance = 0.5, floor = 0) => pickPart(house, floor, p(x, z), tolerance);
  assert.deepEqual(pick(0.2, 0.1), { kind: 'end', point: p(0, 0), floor: 0 });
  assert.deepEqual(pick(5, 0.1), openingAt(DOOR));
  assert.deepEqual(pick(0, 6), openingAt(WINDOW));
  assert.deepEqual(pick(7, 9), stairsAt(FLIGHT));
  assert.deepEqual(pick(10, 3), wallAt(RIGHT));
  assert.equal(pick(3, 10), null);
  assert.equal(pick(20, 20), null);

  // Each of these is within reach of two kinds.
  assert.equal(pick(1.2, 0, 2).kind, 'end');
  house = addStairs(house, p(5, 3));
  assert.equal(pick(5, 0).kind, 'opening');
  house = addStairs(house, p(10, 5));
  assert.equal(pick(10, 5).kind, 'stairs');
});

test('a door can be picked by its swing, and the nearest of a kind wins', () => {
  const house = furnished();
  // The leaf stands open at x = 3.5, and the arc runs from there to x = 6.5.
  assert.deepEqual(pickPart(house, 0, p(3.6, 2), 0.3), openingAt(DOOR));
  assert.deepEqual(pickPart(house, 0, p(3.5 + 3 * Math.SQRT1_2, 3 * Math.SQRT1_2), 0.3), openingAt(DOOR));
  const close = addWall(addWall(createHouse(), 0, p(0, 0), p(20, 0)), 0, p(0, 1), p(20, 1));
  const [first, second] = wallIds(close);
  assert.deepEqual(pickPart(close, 0, p(10, 0.4), 2), wallAt(first));
  assert.deepEqual(pickPart(close, 0, p(10, 0.6), 2), wallAt(second));
  assert.deepEqual(pickPart(close, 0, p(1.1, 0.9), 2), { kind: 'end', point: p(0, 1), floor: 0 });
});

test('a part right under the pointer comes before one that is only near', () => {
  // Stairs beside the left wall, whose faces are at x = 0.25 and 0.5.
  const house = addStairs(exampleHouse(), p(2, 17));
  const left = house.floors[0].walls.find(({ a, b }) => a.x === 0 && b.x === 0).id;
  // A mouse at 24 pixels per foot and a finger at 18.
  for (const tolerance of [10 / 24, 1]) {
    for (const x of [-0.2, 0, 0.1, 0.2]) assert.deepEqual(pickPart(house, 0, p(x, 18), tolerance), wallAt(left), `${x}`);
    assert.equal(pickPart(house, 0, p(0.6, 18), tolerance).kind, 'stairs');
    assert.equal(pickPart(house, 0, p(0.4, 18), tolerance).kind, 'stairs', 'between them the order decides');
  }
  // Beside a door the wall is picked, and on it the door.
  const short = addOpening(addWall(createHouse(), 0, p(0, 0), p(8, 0)), 0, 'door', 'w1', 4);
  assert.equal(pickPart(short, 0, p(2.3, 0), 1).kind, 'wall');
  assert.equal(pickPart(short, 0, p(2.7, 0.2), 1).kind, 'opening');
});

test('wall ends stay easy to grab, also with a finger and beside stairs', () => {
  const house = addStairs(exampleHouse(), p(2, 17));
  for (const at of [p(0, 23.2), p(0.8, 24), p(-0.6, 24.6), p(0, 24)]) {
    assert.deepEqual(pickPart(house, 0, at, 1), { kind: 'end', point: p(0, 24), floor: 0 });
  }
  const { down, move, up, state } = setUp({ house: addRoom(createHouse(), 0, p(0, 0), p(10, 12)), tool: 'select' });
  // 14 pixels along the wall from its end.
  down(10, 11.3, FINGER);
  move(12, 13.3, FINGER);
  up(12, 13.3, FINGER);
  assert.ok(state.house.floors[0].walls.some(({ b }) => b.x === 12 && b.z === 14));
});

test('all of a wall can be picked however far it is zoomed in', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(20, 0));
  assert.deepEqual(pickPart(house, 0, p(10, 0.24), 0.05), wallAt('w1'));
  assert.equal(pickPart(house, 0, p(10, 0.31), 0.05), null);
});

test('on Floor 2 only its own parts can be picked, never the stairs', () => {
  const house = copyOutsideWalls(furnished());
  assert.equal(pickPart(house, 1, p(7, 9), 0.5), null);
  assert.equal(pickPart(house, 1, p(5, 0), 0.5).kind, 'wall');
  assert.equal(pickPart(house, 1, p(5, 0), 0.5).floor, 1);
});

test('a part is kept after an edit only while it is sure to be the same one', () => {
  const house = furnished();
  const shorter = removePart(house, { kind: 'opening', id: DOOR, floor: 0 });
  assert.equal(keepPart(house, shorter, openingAt(DOOR)), null);
  assert.deepEqual(keepPart(house, shorter, openingAt(WINDOW)), openingAt(WINDOW));
  assert.deepEqual(keepPart(house, shorter, stairsAt(FLIGHT)), stairsAt(FLIGHT));
  assert.equal(keepPart(house, removePart(house, stairsAt(FLIGHT)), stairsAt(FLIGHT)), null);
  assert.equal(keepPart(house, house, null), null);

  // Moved and stretched walls are the same walls.
  const wider = moveWall(house, 0, RIGHT, 2, 0);
  for (const id of [RIGHT, TOP]) assert.deepEqual(keepPart(house, wider, wallAt(id)), wallAt(id));
  // A divider splits the top and bottom walls, so their ids now stand for only a part.
  const divided = addWall(house, 0, p(8, 0), p(8, 12));
  assert.ok(wallIds(divided).includes(TOP));
  for (const [before, after] of [[house, divided], [divided, house]]) {
    assert.equal(keepPart(before, after, wallAt(TOP)), null);
    assert.deepEqual(keepPart(before, after, wallAt(LEFT)), wallAt(LEFT));
  }
  // Unless the wall is right where it was moved to.
  const [top] = divided.floors[0].walls.filter(({ id }) => id === TOP);
  assert.deepEqual(keepPart(house, divided, wallAt(TOP), [top.b, top.a]), wallAt(TOP));
});

test('a door shows where it would go, places there and stays chosen', () => {
  const house = addRoom(createHouse(), 0, p(0, 0), p(20, 12));
  const [top] = house.floors[0].walls;
  const { move, down, up, seen, state } = setUp({ house, tool: 'door' });
  move(8.1, 0.2, { buttons: 0 });
  assert.deepEqual(seen.preview, { opening: { type: 'door', wall: top, offset: 8, flip: false } });
  move(0.6, 0.1, { buttons: 0 });
  assert.equal(seen.preview.opening.offset, 2, 'it keeps clear of the corner');
  move(8, 5, { buttons: 0 });
  assert.equal(seen.preview, null, 'nothing away from walls');
  down(8, 0);
  assert.equal(seen.commits.length, 0);
  up(8, 0);
  assert.deepEqual(state.house.floors[0].openings.map(({ wallId, offset }) => [wallId, offset]), [[top.id, 8]]);
  assert.equal(seen.preview, null, 'the next one waits until the mouse moves on');
  assert.equal(state.tool, 'door');
  down(8, 0);
  up(8, 0);
  assert.deepEqual(state.house.floors[0].openings.map(({ offset }) => offset).sort((a, b) => a - b), [5, 8]);
});

test('a window that fits nowhere shows nothing and places nothing', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(4.5, 0));
  const { move, down, up, seen } = setUp({ house, tool: 'window' });
  move(2, 0, { buttons: 0 });
  assert.equal(seen.preview, null);
  down(2, 0);
  up(2, 0);
  assert.equal(seen.commits.length, 0);
});

test('a finger drags a new part into place, and lifting it places it', () => {
  const house = addRoom(createHouse(), 0, p(0, 0), p(20, 12));
  const { move, down, up, seen, state } = setUp({ house, tool: 'window' });
  move(8, 0, { ...FINGER, buttons: 0 });
  assert.equal(seen.preview, null);
  down(8, 0, FINGER);
  assert.equal(seen.preview.opening.offset, 8);
  move(12, 0.7, FINGER);
  assert.equal(seen.preview.opening.offset, 12);
  assert.equal(seen.commits.length, 0);
  up(12, 0.7, FINGER);
  assert.deepEqual(state.house.floors[0].openings.map(({ type, offset }) => [type, offset]), [['window', 12]]);
});

test('every placing, moving or erasing drag can be interrupted', () => {
  const house = furnished();
  const drags = [['door', p(10, 6), p(10, 5)], ['window', p(10, 6), p(10, 5)], ['stairs', p(20, 20), p(22, 20)], ['erase', p(10, 4), p(10, 5)],
    ['select', p(10, 4), p(14, 4)], ['select', p(10, 12), p(14, 14)], ['select', p(5, 0), p(7, 0)], ['select', p(7, 8), p(9, 9)]];
  for (const [tool, from, to] of drags) {
    for (const stop of [
      ({ tools }) => assert.equal(tools.cancel(), true),
      ({ tools }) => tools.pointerCancel({ pointerId: 5 }),
      ({ down }) => down(5, 5, SECOND),
    ]) {
      const run = setUp({ house, tool });
      run.down(from.x, from.z, FINGER);
      run.move(to.x, to.z, FINGER);
      assert.ok(run.seen.preview, tool);
      stop(run);
      assert.equal(run.seen.preview, null);
      run.up(to.x, to.z, FINGER);
      assert.equal(run.state.house, house, tool);
      assert.equal(run.state.selection, null);
    }
  }
});

test('stairs land on the grid on each floor', () => {
  const { move, down, up, seen, state } = setUp({ tool: 'stairs' });
  move(4.1, 6.2, { buttons: 0 });
  assert.deepEqual([seen.preview.stairs.x, seen.preview.stairs.z, seen.preview.stairs.turn], [4, 6, 0]);
  assert.equal(seen.isPressed, false);
  down(4.1, 6.2);
  assert.equal(seen.isPressed, true);
  up(4.1, 6.2);
  assert.deepEqual(state.house.stairs.map(({ x, z }) => [x, z]), [[4, 6]]);
  const upper = setUp({ house: state.house, tool: 'stairs', floor: 1 });
  upper.move(4, 6, { buttons: 0 });
  assert.equal(upper.seen.preview.stairs.floor, 1);
  upper.down(4, 6);
  upper.up(4, 6);
  assert.equal(upper.seen.commits.length, 1);
  assert.equal(upper.state.house.floors.length, 3);
});

test('erasing marks what it would remove, never a wall end, and removes it', () => {
  const { move, down, up, seen, state } = setUp({ house: furnished(), tool: 'erase' });
  move(5, 0, { buttons: 0 });
  assert.deepEqual(seen.preview, { part: openingAt(DOOR) });
  move(0.3, 0, { buttons: 0 });
  assert.deepEqual(seen.preview, { part: wallAt(TOP) });
  move(4, 10, { buttons: 0 });
  assert.equal(seen.preview, null);
  down(4, 10);
  up(4, 10);
  assert.equal(seen.commits.length, 0);
  down(1, 0);
  up(1, 0);
  assert.deepEqual(wallIds(state.house), [RIGHT, BOTTOM, LEFT]);
  assert.deepEqual(state.house.floors[0].openings.map(({ id }) => id), [WINDOW], 'its door goes with it');
  assert.equal(seen.commits.length, 1);
});

test('a click selects, also with a small movement, and a click on nothing clears it', () => {
  for (const [pointer, wobble] of [[{}, 3], [FINGER, 7]]) {
    const { down, move, up, state, seen } = setUp({ house: furnished(), tool: 'select' });
    const click = (x, z) => {
      down(x, z, pointer);
      move(x, z, { ...pointer, dx: wobble });
      up(x, z, { ...pointer, dx: wobble });
    };
    for (const [x, z, part] of [[7, 8, stairsAt(FLIGHT)], [5, 0, openingAt(DOOR)], [10, 3, wallAt(RIGHT)], [10, 11.9, wallAt(RIGHT)]]) {
      click(x, z);
      assert.deepEqual(state.selection, part);
    }
    // Dragging empty space does nothing.
    down(-3, 10, pointer);
    move(-4, 4, pointer);
    up(-4, 4, pointer);
    assert.deepEqual(state.selection, wallAt(RIGHT));
    click(-3, 10);
    assert.equal(state.selection, null);
    assert.equal(seen.commits.length, 0);
  }
});

test('a wall moves only sideways, in half feet, with its room', () => {
  const { down, move, up, state, seen } = setUp({ house: furnished(), tool: 'select' });
  const before = state.house;
  down(10.1, 3);
  move(12.2, 7);
  assert.equal(state.house, before);
  assert.deepEqual(seen.preview.part, wallAt(RIGHT));
  const preview = seen.preview.house;
  up(12.2, 7);
  assert.equal(state.house, preview, 'what was shown is what is kept');
  assert.equal(seen.commits.length, 1);
  assert.deepEqual(state.house.floors[0].walls.find(({ id }) => id === RIGHT), { id: RIGHT, a: p(12, 0), b: p(12, 12) });
  assert.deepEqual(state.selection, wallAt(RIGHT));
});

test('a wall end snaps like drawing does, but not to the walls that move', () => {
  let house = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  house = addWall(house, 0, p(20.2, 0.3), p(20.2, 9.3));
  const { down, move, up, seen, state } = setUp({ house, tool: 'select' });
  down(10, 0);
  // Close to its own line, close to where it was, and then to the other wall's end.
  move(8.1, 0.3);
  assert.deepEqual(plain(seen.preview.at), p(8, 0));
  assert.deepEqual(seen.preview.lengths.map(({ text }) => text), [`8' 0"`]);
  move(10.5, 0);
  assert.deepEqual(plain(seen.preview.at), p(10.5, 0));
  move(20, 0.1);
  assert.deepEqual(plain(seen.preview.at), p(20.2, 0.3));
  up(20, 0.1);
  assert.deepEqual(state.house.floors[0].walls[0], { id: 'w1', a: p(0, 0), b: p(20.2, 0.3) });
  assert.deepEqual(state.selection, wallAt('w1'));
});

test('an edit that is refused or changes nothing is no step, and the part shows where it was', () => {
  const house = furnished();
  for (const [from, to] of [
    [p(0, 0), p(9.8, 0.1)], // would leave the top wall without a length
    [p(10, 3), p(10.1, 9)], // along the wall
    [p(7, 8), p(7.2, 8)], // less than half a grid step
  ]) {
    const { down, move, up, seen, state } = setUp({ house, tool: 'select' });
    down(from.x, from.z);
    move(to.x, to.z);
    assert.equal(seen.preview.house, house);
    if (seen.preview.at) assert.deepEqual(plain(seen.preview.at), from);
    up(to.x, to.z);
    assert.equal(seen.commits.length, 0);
    assert.ok(state.selection);
  }
});

test('a door slides along its wall, and jumps to a wall the pointer is over', () => {
  const house = furnished();
  const { down, move, up, seen, state } = setUp({ house, tool: 'select' });
  const door = ({ floors: [{ openings }] }) => openings.find(({ id }) => id === DOOR);
  // Grabbed by its leaf, 2 ft into the room.
  down(3.5, 2);
  move(4.6, 2);
  assert.deepEqual([door(seen.preview.house).wallId, door(seen.preview.house).offset], [TOP, 6]);
  move(10, 5);
  assert.deepEqual([door(seen.preview.house).wallId, door(seen.preview.house).offset], [RIGHT, 5]);
  up(10, 5);
  assert.equal(door(state.house).wallId, RIGHT);
  assert.deepEqual(state.selection, openingAt(DOOR));
  assert.equal(seen.commits.length, 1);
});

test('a wall whose id stands for only a piece of it after the drag is let go', () => {
  // The top wall ends up over the right one and past its end, at (18, 12).
  const house = addRoom(createHouse(), 0, p(14, 6), p(18, 12));
  const { down, move, up, seen, state } = setUp({ house, tool: 'select' });
  const [top] = wallIds(house);
  down(14, 6);
  move(18, 14);
  assert.equal(seen.preview.part, null);
  assert.deepEqual(seen.preview.walls.map((ends) => ends.map(plain)), [[p(18, 6), p(18, 14)]]);
  up(18, 14);
  assert.deepEqual(wallIds(state.house).sort(), wallIds(house).sort());
  const { a, b } = state.house.floors[0].walls.find(({ id }) => id === top);
  assert.deepEqual([a.z, b.z].sort((m, n) => m - n), [12, 14], 'only the piece past the corner');
  assert.equal(state.selection, null);
});

test('moving a wall onto another lets go of it', () => {
  const house = addWall(addRoom(createHouse(), 0, p(0, 0), p(20, 12)), 0, p(0, 6), p(20, 6));
  const { down, move, up, seen, state } = setUp({ house, tool: 'select' });
  const divider = house.floors[0].walls.find(({ a, b }) => a.z === 6 && b.z === 6);
  down(8, 6);
  move(8, 0);
  assert.equal(seen.preview.part, null);
  assert.deepEqual(seen.preview.walls, [[p(0, 0), p(20, 0)]]);
  up(8, 0);
  assert.ok(!wallIds(state.house).includes(divider.id));
  assert.equal(state.selection, null);
});

test('flip, rotate and delete change the selection once, and nothing else', () => {
  const run = setUp({ house: furnished(), tool: 'select' });
  const { tools, state, seen, view } = run;
  const select = (x, z) => { run.down(x, z); run.up(x, z); };
  assert.equal(tools.act('delete'), false, 'nothing is selected');
  select(5, 0);
  tools.act('rotate');
  assert.equal(seen.commits.length, 0, 'a door does not rotate');
  tools.act('flip');
  assert.equal(state.house.floors[0].openings[0].flip, true);
  select(7, 8);
  tools.act('rotate');
  assert.equal(state.house.stairs[0].turn, 1);
  assert.deepEqual(state.house, { ...rotateStairs(furnished(), FLIGHT), floors: state.house.floors });
  view.lift = 1;
  assert.equal(tools.act('delete'), false, 'not in 3D, where it does not show');
  view.lift = 0;
  run.down(20, 20);
  assert.equal(tools.act('delete'), false, 'not during a drag');
  tools.cancel();
  assert.equal(tools.act('delete'), true);
  assert.equal(state.house.stairs.length, 0);
  assert.equal(seen.commits.length, 3);
});

test('choosing another tool clears the selection, and choosing Select again does not', () => {
  const { down, up, tools, state, seen } = setUp({ house: furnished(), tool: 'select' });
  down(5, 0);
  up(5, 0);
  tools.setTool('select');
  assert.deepEqual(state.selection, openingAt(DOOR));
  tools.setTool('door');
  assert.equal(state.selection, null);
  assert.deepEqual(seen.lifts, [0, 0]);
});

test('an off-grid wall end dragged away and back to its start is no change', () => {
  const house = addWall(createHouse(), 0, p(0.2, 0.3), p(9.6, 0.3));
  for (const pointer of [{}, FINGER]) {
    const { down, move, up, seen } = setUp({ house, tool: 'select' });
    down(9.65, 0.25, pointer);
    move(14, 5, pointer);
    move(9.65, 0.25, { ...pointer, dx: 2 });
    assert.deepEqual(plain(seen.preview.at), p(9.6, 0.3));
    up(9.65, 0.25, { ...pointer, dx: 2 });
    assert.equal(seen.commits.length, 0);
  }
});

test('stairs are not offered where the same flight already stands', () => {
  const { move, down, up, seen } = setUp({ house: addStairs(createHouse(), p(5, 5)), tool: 'stairs' });
  move(5.1, 5, { buttons: 0 });
  assert.equal(seen.preview, null);
  down(5.1, 5);
  up(5.1, 5);
  assert.equal(seen.commits.length, 0);
  move(6, 5, { buttons: 0 });
  assert.deepEqual(seen.preview.stairs, { ...p(6, 5), turn: 0, floor: 0 });
});

test('a stair drag reports the snapped duplicate only on release', () => {
  for (const floor of [0, 1]) {
    let house = addFloor(createHouse());
    for (const x of [5, 15]) {
      house = addStairs(house, p(x, 5), floor);
      house = rotateStairs(house, house.stairs.at(-1).id);
    }
    const { down, move, up, state, seen } = setUp({ house, tool: 'select', floor });
    down(5, 5);
    move(14.9, 5);
    assert.deepEqual(seen.overlaps, []);
    up(14.9, 5);
    assert.equal(state.house, house);
    const [flight] = house.stairs;
    assert.deepEqual(seen.overlaps, [{ ...flight, x: 15 }]);

    down(5, 5);
    move(14.9, 5);
    up(5, 5);
    down(5, 5);
    up(5.21, 5);
    assert.equal(state.house, house);
    assert.equal(seen.overlaps.length, 1);
  }
});

test('a stair drag can align flights across floors without an overlap notice', () => {
  const house = addStairs(addStairs(createHouse(), p(5, 5)), p(15, 5), 1);
  const { down, up, state, seen } = setUp({ house, tool: 'select' });
  down(5, 5);
  up(15, 5);
  assert.deepEqual(state.house.stairs.map(plain), [p(15, 5), p(15, 5)]);
  assert.deepEqual(seen.overlaps, []);
});

test('a door or window that cannot be placed says whether a wall was there', () => {
  const house = addWall(addWall(createHouse(), 0, p(0, 0), p(20, 0)), 0, p(0, 9), p(3, 9));
  for (const tool of ['door', 'window']) {
    const { down, up, seen } = setUp({ house, tool });
    const click = (x, z) => { down(x, z); up(x, z); };
    click(10, 5);
    assert.deepEqual(seen.misses, [[tool, false]]);
    click(1.5, 9);
    assert.deepEqual(seen.misses, [[tool, false], [tool, true]], 'too short for it');
    click(10, 0);
    assert.equal(seen.misses.length, 2);
    assert.equal(seen.commits.length, 1);
  }
  // Nothing to say where there is no wall at all, because the canvas already says it.
  const { down, up, seen } = setUp({ tool: 'door' });
  down(5, 5);
  up(5, 5);
  for (const tool of ['erase', 'select', 'wall']) {
    const other = setUp({ house, tool });
    other.down(10, 5);
    other.up(10, 5);
    seen.misses.push(...other.seen.misses);
  }
  assert.deepEqual(seen.misses, []);
});

test('dragging a column aligns off-grid centres and repeats or halves the gap', () => {
  const house = createHouse();
  house.floors[0].columns = [{ id: 'c1', ...p(1.2, 2.1) }, { id: 'c2', ...p(8.7, 2.1) }];
  house.nextId = 3;
  const { down, move, up, seen, state, tools } = setUp({ house, tool: 'column' });
  down(4, 8);
  move(16.1, 2.2);
  assert.equal(seen.preview.intervals[0].text, `7' 6"`);
  assert.deepEqual(plain(seen.preview.house.floors[0].columns.at(-1)), p(16.2, 2.1));
  move(4.85, 2.2);
  assert.equal(seen.preview.intervals[0].text, `3' 9"`);
  tools.cancel();
  assert.equal(seen.preview, null);
  up(4.85, 2.2);
  assert.equal(state.house, house);
  down(4.85, 2.2);
  up(4.85, 2.2);
  assert.ok(Math.abs(state.house.floors[0].columns.at(-1).x - 4.95) < 1e-8);
});

test('a new wall aligns with an opening centre within a few pixels, exact input wins', () => {
  let house = addWall(createHouse(), 0, p(0, 0), p(18, 0));
  house = addOpening(house, 0, 'door', house.floors[0].walls[0].id, 6.35);
  for (const scale of [12, 50]) {
    const { state, seen, move, down, up } = setUp({ house, scale });
    down(2, 5);
    move(6.35 + 3 / scale, 12);
    assert.equal(seen.preview.at.x, 6.35);
    assert.equal(seen.preview.guides[0][1].z, 0);
    move(6.35 + 6 / scale, 12);
    assert.notEqual(seen.preview.at.x, 6.35);
    up(6.35 + 3 / scale, 12);
    assert.equal(state.house.floors[0].walls.at(-1).b.x, 6.35);
  }
  const { state, seen, down, move } = setUp({ house });
  state.exact = { length: 4.2 };
  down(2, 5);
  move(6.4, 5);
  assert.equal(seen.preview.at.x, 6.2);
  assert.equal(seen.preview.guides, undefined);
});

test('refused paste of a wall marks the proposed line until moved clear', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  const { tools, state, down, move, up, seen } = setUp({ house, tool: 'select' });
  down(5, 0);
  up(5, 0);
  tools.act('copy');
  tools.act('paste');
  down(5, 0);
  assert.deepEqual(seen.preview.invalid.lines, [[p(0, 0), p(10, 0)]]);
  move(5, 8);
  assert.equal(seen.preview.invalid, undefined);
  assert.equal(state.house, house);
  up(5, 8);
  assert.equal(state.house.floors[0].walls.length, 2);
});

const rejectedFlight = (x, z) => [stairFootprint({ x, z, turn: 0 }).map((point) => [point.x, point.z])];

test('the stair limit marks a free spot and explains the refusal on release', () => {
  let house = createHouse();
  for (let i = 0; i < LIMITS.stairs; i++) house = addStairs(house, p(i * 4, 0));
  const { down, up, state, seen } = setUp({ house, tool: 'stairs' });
  down(0, 20);
  assert.deepEqual(seen.preview.invalid.areas, [rejectedFlight(0, 20)]);
  assert.deepEqual(seen.invalid, []);
  up(0, 20);
  assert.equal(state.house, house);
  assert.equal(seen.commits.length, 0);
  assert.deepEqual(seen.overlaps, []);
  assert.match(seen.invalid[0], /200.*flights/i);
});

test('an edge grip can carry a flight outside the plan, but returning to its start stays quiet', () => {
  const edge = LIMITS.reach;
  const house = addStairs(createHouse(), p(edge - 1, 0));
  const { down, move, up, state, seen } = setUp({ house, tool: 'select' });
  down(edge - 2, 0);
  move(edge, 0);
  assert.deepEqual(seen.preview.invalid.areas, [rejectedFlight(edge + 1, 0)]);
  move(edge - 2, 0);
  assert.ok(!seen.preview.invalid);
  up(edge - 2, 0);
  assert.deepEqual(seen.invalid, []);
  down(edge - 2, 0);
  move(edge, 0);
  assert.deepEqual(seen.invalid, []);
  up(edge, 0);
  assert.match(seen.invalid[0], /plan boundary/i);
  assert.deepEqual(seen.overlaps, []);
  assert.equal(state.house, house);
  assert.equal(seen.commits.length, 0);
});
