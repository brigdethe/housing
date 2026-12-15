import { addFloor } from '../src/edits.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRoom, addWall, moveWallEnd } from '../src/edits.js';
import { createHouse, distance } from '../src/house.js';
import { findRooms } from '../src/rooms.js';
import { parseHouse, serializeHouse } from '../src/storage.js';
import { createTools } from '../src/tools.js';
import { SCALES, TABLET_SCALE, drawHouses, drawer, hiddenGaps, missBy, p, randomFrom } from './near-miss-helpers.js';

const plain = ({ x, z }) => p(x, z);
const linesOf = (run) => run.walls().map(({ a, b }) => [plain(a), plain(b)]);
// Every zoom from far out to close up, in pixels per foot.
const ZOOMS = [4, 8, 20, 31, 60, 200];
// How far each pointer reaches for walls, in pixels, and zooms where that is more and less than 1 ft.
const REACHES = [
  { pointerType: 'mouse', far: [4, 8, 9], near: [11, 20, 31, 60, 200] },
  { pointerType: 'touch', far: [4, 8, 12, 17], near: [19, 31, 60, 200] },
];
const eachZoom = (name) => REACHES.flatMap(({ pointerType, [name]: scales }) => scales.map((scale) => ({ pointerType, scale })));
const sizes = Object.entries(SCALES);

test('the last of four walls, started 11 px from the corner, closes the room', () => {
  for (const [size, scale] of sizes) {
    const run = drawer(createTools, { scale });
    run.drag(p(-8, -6), p(8, -6));
    run.drag(p(8, -6), p(8, 6));
    run.drag(p(8, 6), p(-8, 6));
    run.drag(p(-8, 6), p(-8, -6), { dy: -11 });
    assert.deepEqual(findRooms(run.walls()).map(({ area }) => area), [192], size);
    assert.equal(run.walls().length, 4);
  }
});

test('four walls that each miss by 8 to 12 px make one closed room', () => {
  const random = randomFrom(7);
  const miss = () => {
    const [far, turn] = [8 + 4 * random(), random() * 2 * Math.PI];
    return { dx: far * Math.cos(turn), dy: far * Math.sin(turn) };
  };
  for (const [size, scale] of sizes) {
    for (let i = 0; i < 300; i += 1) {
      const run = drawer(createTools, { scale });
      const corners = [p(-9, -6), p(9, -6), p(9, 6), p(-9, 6)];
      const ends = [];
      for (const k of [0, 1, 2, 3]) {
        const [[from, to]] = run.drag(ends[k - 1]?.[1] ?? corners[k], ends[0]?.[k === 3 ? 0 : -1] ?? corners[(k + 1) % 4], miss(), miss()).walls;
        ends.push([from, to]);
      }
      assert.equal(findRooms(run.walls()).length, 1, `${size}, house ${i}`);
      assert.equal(run.walls().length, 4, `${size}, house ${i}`);
    }
  }
});

test('no house of 2,000 looks closed without being closed', () => {
  for (const [size, scale] of sizes) {
    for (const error of [4, 6, 8]) {
      const { onlyLooks } = drawHouses({ createTools, findRooms }, { count: 2000, error, scale });
      assert.equal(onlyLooks, 0, `${size}, ${error} px`);
    }
  }
});

test('fingers on a tablet close at least as many houses as they did, and none only looks closed', () => {
  const { closed, onlyLooks } = drawHouses({ createTools, findRooms }, { count: 2000, error: 8, scale: TABLET_SCALE, pointerType: 'touch' });
  assert.equal(onlyLooks, 0);
  // With the same reach but hidden gaps, 15% stayed open.
  assert.ok(closed >= 2000 * 0.85, `${closed} of 2,000 closed`);
});

// Draws at random, at any zoom, and checks the loose ends after every drag. `kinds` are the
// tools to use.
function scribble({ kinds, houses, drags, seed }) {
  const random = randomFrom(seed);
  const spot = () => p(random() * 30 - 15, random() * 20 - 10);
  for (let i = 0; i < houses; i += 1) {
    const floor = i % 2;
    const scale = ZOOMS[i % ZOOMS.length];
    let house = addFloor(createHouse());
    if (floor === 1) house = addWall(addRoom(house, 0, p(-9, -6), p(9, 6)), 0, p(-9, -2), p(9, 5));
    const pointerType = i % 4 < 2 ? 'mouse' : 'touch';
    const run = drawer(createTools, { house, floor, scale, pointerType });
    for (let k = 0; k < drags; k += 1) {
      run.tools.setTool(kinds[Math.floor(random() * kinds.length)]);
      const ends = run.walls().flatMap(({ a, b }) => [a, b]);
      const isMove = run.state.tool === 'select';
      if (isMove && ends.length === 0) continue;
      const pick = () => ends[Math.floor(random() * ends.length)];
      const near = () => (ends.length > 0 && random() < 0.5 ? pick() : spot());
      const [from, to] = [isMove ? pick() : near(), near()];
      run.drag(from, to, isMove ? {} : missBy(random, 8), missBy(random, 12));
      assert.deepEqual(hiddenGaps(run.walls()), [], `house ${i}, drag ${k}, ${run.state.tool}, ${pointerType}, ${scale} px per foot`);
    }
  }
}

test('after random drawing, no loose end hides beside another wall', () => {
  scribble({ kinds: ['wall', 'room'], houses: 600, drags: 8, seed: 3 });
});

test('after random drawing and dragging of wall ends, no loose end hides beside another wall', () => {
  scribble({ kinds: ['wall', 'select'], houses: 600, drags: 4, seed: 3 });
});

test('an end 1 ft from a wall or a wall end stays there when zoomed in enough', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  for (const { pointerType, scale } of eachZoom('near')) {
    for (const [from, to] of [
      [p(5, 6), p(5, 1)], [p(11, 0), p(11, 8)], [p(5, -6), p(5, -1)], [p(-1, 0), p(-9, 0)], [p(11, 1), p(18, 1)],
    ]) {
      const run = drawer(createTools, { house, scale, pointerType });
      run.drag(from, to);
      assert.deepEqual(linesOf(run), [[p(0, 0), p(10, 0)], [from, to]], `${pointerType}, ${scale} px per foot`);
    }
    const rooms = drawer(createTools, { house, scale, pointerType, tool: 'room' });
    rooms.drag(p(0, 1), p(10, 7));
    assert.equal(rooms.walls().length, 5);
    assert.deepEqual(linesOf(rooms)[1], [p(0, 1), p(10, 1)]);

    const moved = drawer(createTools, { house: addWall(house, 0, p(5, 8), p(5, 3)), scale, pointerType, tool: 'select' });
    moved.drag(p(5, 3), p(5, 1));
    assert.deepEqual(linesOf(moved)[1], [p(5, 8), p(5, 1)]);
  }
});

test('zoomed out so far that 1 ft is within reach, an end that close joins', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  for (const { pointerType, scale } of eachZoom('far')) {
    for (const [from, to, joined] of [
      [p(5, 9), p(5, 1), [p(5, 9), p(5, 0)]], [p(5, -9), p(5, -1), [p(5, -9), p(5, 0)]], [p(0, -1), p(0, -9), [p(0, 0), p(0, -9)]],
    ]) {
      const run = drawer(createTools, { house, scale, pointerType });
      const { walls } = run.drag(from, to);
      assert.deepEqual(walls.map((line) => line.map(plain)), [joined], `${pointerType}, ${scale} px per foot`);
      assert.deepEqual(linesOf(run).at(-1), joined);
    }
    const moved = drawer(createTools, { house: addWall(house, 0, p(5, 18), p(5, 9)), scale, pointerType, tool: 'select' });
    moved.drag(p(5, 9), p(5, 1));
    assert.ok(linesOf(moved).some(([a, b]) => distance(a, p(5, 18)) === 0 && distance(b, p(5, 0)) === 0));
  }
});

test('zoomed far out, a click and a short drag beside a wall draw nothing, and a longer one draws', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(40, 0));
  for (const { pointerType, scale } of eachZoom('far')) {
    const reach = (pointerType === 'touch' ? 18 : 10) / scale;
    for (const start of [p(0, 0), p(20, 0), p(40, 0)]) {
      for (const to of [start, p(start.x, 1), p(start.x, reach * 0.9)]) {
        const run = drawer(createTools, { house, scale, pointerType });
        assert.deepEqual(run.drag(start, to).walls, [], `${pointerType}, ${scale} px per foot`);
        assert.equal(run.state.house, house);
      }
      const run = drawer(createTools, { house, scale, pointerType });
      run.drag(start, p(start.x, Math.ceil(reach) + 1));
      assert.deepEqual(linesOf(run).at(-1), [start, p(start.x, Math.ceil(reach) + 1)]);
    }
  }
});

test('walls of 1 ft can be drawn, alone and from another wall, and half a foot is not pulled back', () => {
  const house = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  for (const { pointerType, scale } of eachZoom('near')) {
    for (const [from, to] of [[p(5, 5), p(6, 5)], [p(5, 0), p(5, 1)], [p(10, 0), p(10, -1)], [p(10, 0), p(11, 0)], [p(5, 0), p(6, 1)]]) {
      const run = drawer(createTools, { house, scale, pointerType });
      const [line] = run.drag(from, to).walls;
      assert.deepEqual(line.map(plain), [from, to], `${pointerType}, ${scale} px per foot`);
      assert.notEqual(run.state.house, house);
    }
  }
  const short = drawer(createTools, { house, scale: 31 });
  assert.deepEqual(short.drag(p(5, 0), p(5, 0.6)).walls.map((line) => line.map(plain)), [[p(5, 0), p(5, 0.5)]]);
});

test('a drag back to the start draws nothing, beside other walls too', () => {
  const house = addWall(addWall(createHouse(), 0, p(0, 0), p(10, 0)), 0, p(5, 0), p(5, 8));
  for (const tool of ['wall', 'room']) {
    for (const { pointerType, scale } of [...eachZoom('far'), ...eachZoom('near')]) {
      for (const start of [p(0, 0), p(5, 0), p(5, 4), p(7, 3)]) {
        const run = drawer(createTools, { house, scale, tool, pointerType });
        run.tools.pointerDown(run.event(start));
        run.tools.pointerMove(run.event(p(9, 7)));
        run.tools.pointerMove(run.event(start, { dx: 1 }));
        assert.deepEqual(run.seen.preview.walls, []);
        run.tools.pointerUp(run.event(start, { dx: 1 }, { buttons: 0 }));
        assert.equal(run.state.house, house);
      }
    }
  }
});

test('the ring, the preview and the stored wall agree', () => {
  const house = addWall(addWall(createHouse(), 0, p(0, 0), p(12, 0)), 0, p(0, 0), p(9, 9));
  for (const to of [p(6, 0.6), p(6, -0.6), p(12.6, 0.5), p(0.6, -0.6), p(5.4, 5), p(5, 5.4)]) {
    for (const scale of ZOOMS) {
      const run = drawer(createTools, { house, scale });
      const { at, walls } = run.drag(p(6, -8), to);
      assert.notEqual(at.kind, 'grid', 'the ring shows that it joins');
      assert.deepEqual(plain(walls[0][1]), plain(at));
      assert.ok(run.walls().some(({ a, b }) => [a, b].some((end) => distance(end, at) < 1e-6)));
      assert.deepEqual(hiddenGaps(run.walls()), []);
    }
  }
});

test('a wall drawn just past or just short of a loose end takes that end along', () => {
  // The divider stops half a foot short of one wall and half a foot past the other.
  for (const [line, end] of [[[p(-5, 8.5), p(15, 8.5)], p(5, 8.5)], [[p(-5, 7.5), p(15, 7.5)], p(5, 7.5)]]) {
    const run = drawer(createTools, { house: addWall(createHouse(), 0, p(5, 0), p(5, 8)), scale: 31 });
    const { walls } = run.drag(...line);
    assert.deepEqual(walls.map((ends) => ends.map(plain)), [line, [p(5, 0), end]], 'the preview shows it');
    assert.deepEqual(linesOf(run)[0], [p(5, 0), end]);
    assert.equal(run.walls().length, 3);
    assert.equal(run.seen.commits, 1);
  }
});

test('every corner of a room joins the walls beside it', () => {
  // Only the top right corner, which no pointer touches, is near this wall.
  const right = drawer(createTools, { house: addWall(createHouse(), 0, p(10.5, -8), p(10.5, 1)), tool: 'room', scale: 31 });
  const { at, walls } = right.drag(p(0, 0), p(10, 8));
  assert.deepEqual(plain(at), p(10.5, 8));
  assert.ok(walls.slice(0, 4).flat().some((end) => distance(end, p(10.5, 0)) === 0));
  assert.deepEqual(findRooms(right.walls()).map(({ area }) => area), [84]);
  assert.deepEqual(hiddenGaps(right.walls()), []);
});

test('Floor 2 joins the grey walls from the same distance, and its own walls first', () => {
  const below = addRoom(addFloor(createHouse()), 0, p(0, 0), p(20, 12));
  for (const scale of [20.8, 31, 60]) {
    const run = drawer(createTools, { house: below, floor: 1, scale });
    run.drag(p(0.5, 0.5), p(19.5, 0.5));
    assert.deepEqual(linesOf(run), [[p(0, 0), p(20, 0)]]);
  }
  // Its own wall is 1 ft inside the grey one, and the end lands between them.
  const run = drawer(createTools, { house: addWall(below, 1, p(1, 2), p(1, 10)), floor: 1, scale: 31 });
  run.drag(p(8, 6), p(0.5, 6));
  assert.deepEqual(hiddenGaps(run.walls()), []);
  assert.equal(run.walls().length, 3);
});

test('a saved house with a hidden gap opens unchanged, and drawing elsewhere leaves it', () => {
  let house = createHouse();
  for (const [a, b] of [[p(0, 0), p(16, 0)], [p(16, 0), p(16, 12)], [p(16, 12), p(0, 12)], [p(0, 11.5), p(0, 0)]]) house = addWall(house, 0, a, b);
  assert.equal(hiddenGaps(house.floors[0].walls).length > 0, true);
  const opened = parseHouse(serializeHouse(house));
  assert.deepEqual(opened, house);
  const run = drawer(createTools, { house: opened, scale: 20 });
  run.drag(p(30, 0), p(30, 9));
  assert.deepEqual(run.walls().slice(0, 4), house.floors[0].walls);
  // Dragging the end to the corner closes it.
  run.tools.setTool('select');
  run.drag(p(0, 11.5), p(0, 12), {}, { dy: 2 });
  assert.equal(findRooms(run.walls()).length, 1);
  assert.equal(findRooms(moveWallEnd(house, 0, p(0, 11.5), p(0, 12)).floors[0].walls).length, 1);
});
