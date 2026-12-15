import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectFloor } from '../src/walls.js';
import { findOutlines, findRooms, polygonArea } from '../src/rooms.js';

const walls = (...lines) => lines.map(([x1, z1, x2, z2], i) => ({ id: `w${i + 1}`, a: { x: x1, z: z1 }, b: { x: x2, z: z2 } }));
const connect = (lines) => connectFloor({ walls: walls(...lines), openings: [] }, 100).floor;
const shift = (lines, dx, dz, scale) => lines.map(([x1, z1, x2, z2]) => [x1 * scale + dx, z1 * scale + dz, x2 * scale + dx, z2 * scale + dz]);
const areas = (outlines) => outlines.map(polygonArea).sort((a, b) => a - b);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-3, `${actual} is not near ${expected}`);

const box = [[0, 0, 20, 0], [20, 0, 20, 12], [20, 12, 0, 12], [0, 12, 0, 0]];

test('rooms and outline', () => {
  const { walls: all } = connect([...box, [10, 0, 10, 12]]);
  assert.deepEqual(findRooms(all).map((r) => r.area), [120, 120]);
  assert.equal(findOutlines(all).length, 1);
  assert.equal(findOutlines(all)[0].length, 4);
  assert.equal(polygonArea(findOutlines(all)[0]), 240);
});
test('open walls and loose ends make no room', () => {
  assert.deepEqual(findRooms(connect(box.slice(0, 3)).walls), []);
  assert.deepEqual(findOutlines(connect(box.slice(0, 3)).walls), []);
  assert.equal(findRooms(connect([...box, [20, 6, 30, 6]]).walls).length, 1);
});
test('a room inside a room adds no outline; separate buildings each have one', () => {
  assert.equal(findOutlines(connect([...box, ...shift(box, 5, 3, 0.25)]).walls).length, 1);
  assert.equal(findOutlines(connect([...box, ...shift(box, 40, 0, 1)]).walls).length, 2);
});

test('no walls give no rooms or outlines', () => {
  assert.deepEqual(findRooms([]), []);
  assert.deepEqual(findOutlines([]), []);
});
test('a chain of loose walls inside and outside leaves the outline alone', () => {
  const { walls: all } = connect([...box, [20, 6, 30, 6], [30, 6, 30, 9], [0, 5, 6, 5], [6, 5, 6, 8]]);
  assert.deepEqual(findRooms(all).map((r) => r.area), [240]);
  assert.deepEqual(areas(findOutlines(all)), [240]);
  assert.equal(findOutlines(all)[0].length, 4);
});
test('two buildings joined by one wall give two outlines', () => {
  const { walls: all } = connect([...box, ...shift(box, 40, 0, 1), [20, 6, 40, 6]]);
  assert.equal(findRooms(all).length, 2);
  assert.deepEqual(areas(findOutlines(all)), [240, 240]);
  assert.ok(findOutlines(all).every((outline) => outline.length === 4));
});
test('an inner room linked to the outer wall adds no outline', () => {
  const { walls: all } = connect([...box, ...shift(box, 5, 3, 0.25), [0, 4, 5, 4]]);
  assert.deepEqual(areas(findOutlines(all)), [240]);
});
test('rooms touching only at a corner give separate simple outlines', () => {
  const { walls: all } = connect([...box, ...shift(box, 20, 12, 1)]);
  const outlines = findOutlines(all);
  assert.deepEqual(areas(outlines), [240, 240]);
  for (const outline of outlines) assert.equal(new Set(outline.map((p) => `${p.x},${p.z}`)).size, 4);
});
test('a corner touching the middle of a wall gives separate outlines', () => {
  const { walls: all } = connect([...box, [20, 6, 26, 2], [26, 2, 26, 10], [26, 10, 20, 6]]);
  assert.deepEqual(areas(findOutlines(all)), [24, 240]);
});
test('rooms meeting at corners around a courtyard give one outline', () => {
  const square = [[0, 0, 10, 0], [10, 0, 10, 10], [10, 10, 0, 10], [0, 10, 0, 0]];
  const ring = [[10, 0], [0, 10], [20, 10], [10, 20]].flatMap(([x, z]) => shift(square, x, z, 1));
  const { walls: all } = connect(ring);
  assert.deepEqual(findRooms(all).map((r) => r.area), [100, 100, 100, 100, 100]);
  assert.deepEqual(areas(findOutlines(all)), [500]);
});
test('walls crossing at an angle still make rooms', () => {
  const { walls: all } = connect([...box, [0, 0, 20, 12], [0, 12, 20, 0], [-3, 5, 23, 8.5]]);
  const rooms = findRooms(all);
  assert.equal(rooms.length, 7);
  near(rooms.reduce((sum, r) => sum + r.area, 0), 240);
  assert.equal(findOutlines(all).length, 1);
  assert.equal(findOutlines(all)[0].length, 4);
  near(polygonArea(findOutlines(all)[0]), 240);
});
test('a divider a hair from a corner keeps the room closed', () => {
  const { walls: all } = connect([...box, [0.05, 0, 0.05, 6]]);
  assert.deepEqual(findRooms(all).map((r) => r.area), [240]);
});
test('rooms and outlines run the same way round and leave the walls alone', () => {
  const { walls: all } = connect([...box, [10, 0, 10, 12]]);
  const before = structuredClone(all);
  const turn = (points) => Math.sign(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p.x * q.z - q.x * p.z;
  }, 0));
  assert.deepEqual([...findRooms(all).map((r) => r.points), ...findOutlines(all)].map(turn), [1, 1, 1]);
  findOutlines(all)[0][0].x = 99;
  findRooms(all)[0].points[0].x = 99;
  assert.deepEqual(all, before);
});
test('area is positive whichever way the points run', () => {
  const square = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }];
  assert.equal(polygonArea(square), 16);
  assert.equal(polygonArea([...square].reverse()), 16);
});
