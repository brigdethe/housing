import { addFloor } from '../src/edits.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createHouse, doorSwing, pointOnWall } from '../src/house.js';
import { addOpening, addRoom, addStairs, addWall, copyOutsideWalls, flipDoor, rotateStairs } from '../src/edits.js';
import { setWallHeights } from '../src/heights.js';
import { exampleHouse } from '../src/example.js';
import { buildHouse } from '../src/model/building.js';
import { buildPlanMarks } from '../src/plan-marks.js';
import { close, named, p } from './model-helpers.js';

const between = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Every mark line as [start, end] plan points.
function lines(group, name) {
  const [marks] = named(group, name);
  if (!marks) return [];
  const { instanceStart, instanceEnd } = marks.geometry.attributes;
  return Array.from({ length: instanceStart.count }, (_, i) =>
    [instanceStart, instanceEnd].map((ends) => p(ends.getX(i), ends.getZ(i))));
}

test('an unflipped door hinges near the start of its wall and opens to its right', () => {
  const house = addOpening(addWall(createHouse(), 0, p(0, 0), p(10, 0)), 0, 'door', 'w1', 5);
  const [{ walls: [wall], openings: [door] }] = house.floors;
  // Along (1, 0), the opening side (-dz, dx) is (0, 1).
  assert.deepEqual(doorSwing(wall, door), { hinge: p(3.5, 0), latch: p(6.5, 0), open: p(3.5, 3) });
  assert.deepEqual(doorSwing(wall, { ...door, flip: true }), { hinge: p(6.5, 0), latch: p(3.5, 0), open: p(6.5, -3) });
});

test('the 3D door and its plan mark hinge at the same end and open to the same side', () => {
  for (const [a, b] of [[p(0, 0), p(10, 0)], [p(0, 10), p(0, 0)], [p(9, 12), p(0, 0)]]) {
    let house = addOpening(addWall(createHouse(), 0, a, b), 0, 'door', 'w1', 5);
    for (const flip of [false, true]) {
      const [{ walls: [wall], openings: [door] }] = house.floors;
      assert.equal(door.flip, flip);
      const { hinge, latch, open } = doorSwing(wall, door);
      const model = buildHouse(house);
      model.updateMatrixWorld(true);
      const solid = named(model, 'Hinge')[0].getWorldPosition(new Vector3());

      assert.ok(between(solid, hinge) < 0.5, 'same end');
      assert.ok(between(solid, latch) > 2.5);
      const middle = pointOnWall(wall, door.offset);
      const side = (solid.x - middle.x) * (open.x - hinge.x) + (solid.z - middle.z) * (open.z - hinge.z);
      assert.ok(side > 0.1, 'same side');

      // The drawn mark has the door standing open, and an arc from there to the latch.
      const drawn = lines(buildPlanMarks({ house, floor: 0 }), 'Door swings');
      assert.ok(drawn.some(([from, to]) => between(from, hinge) < 1e-4 && between(to, open) < 1e-4));
      assert.ok(drawn.some(([, to]) => between(to, latch) < 1e-4));
      house = flipDoor(house, 0, door.id);
    }
  }
});

test('marks belong to the floor being drawn', () => {
  const house = addStairs(copyOutsideWalls(exampleHouse()), p(10, 12));
  const first = buildPlanMarks({ house, floor: 0 });
  const second = buildPlanMarks({ house, floor: 1 });
  assert.equal(lines(first, 'Window lines').length, 7 * 3);
  assert.equal(lines(second, 'Window lines').length, 0);
  assert.equal(lines(second, 'Door swings').length, 0);
  // 16 steps have 15 lines between them. Floor 2 shows only the outline.
  assert.equal(lines(first, 'Stairs').length, 4 + 15);
  assert.equal(lines(second, 'Stairs').length, 4);
  // Only Floor 1 says which way they climb.
  assert.equal(lines(second, 'Stair arrows').length, 0);
  assert.equal(named(first, 'Guide floor').length, 0);
  assert.equal(named(second, 'Guide floor').length, 1);
});

test('an empty house only has its grid', () => {
  const marks = buildPlanMarks({ house: addFloor(createHouse()), floor: 1 });
  assert.deepEqual(marks.children.map((child) => child.name), ['Grid']);
  assert.equal(buildPlanMarks({ house: addRoom(createHouse(), 0, p(0, 0), p(5, 5)), floor: 0 }).children.length, 1);
});

test('an arrow on the stairs points to the top step', () => {
  const uphill = [p(0, -1), p(1, 0), p(0, 1), p(-1, 0)];
  let house = addStairs(createHouse(), p(10, 12));
  for (const direction of uphill) {
    const [shaft, ...head] = lines(buildPlanMarks({ house, floor: 0 }), 'Stair arrows');
    const [tail, tip] = shaft;
    const ahead = (from, to) => (to.x - from.x) * direction.x + (to.z - from.z) * direction.z;
    assert.ok(ahead(tail, tip) > 2 && Math.abs(between(tail, tip) - ahead(tail, tip)) < 1e-4);
    assert.equal(head.length, 2);
    for (const [from, to] of head) assert.ok(between(to, tip) < 1e-4 && ahead(from, to) > 0);
    house = rotateStairs(house, house.stairs[0].id);
  }
});

test('while a part is moved, the marks include the walls as they would become', () => {
  const house = exampleHouse();
  assert.equal(named(buildPlanMarks({ house, floor: 0 }), 'Moved walls').length, 0);
  const marks = buildPlanMarks({ house, floor: 0, hasWalls: true });
  assert.equal(named(marks, 'Moved walls').length, 1);
  assert.equal(marks.userData.hasWalls, true);
});

test('low walls are drawn lighter, up to their doors, and full and taller ones are not', () => {
  const walls = addWall(addRoom(createHouse(), 0, p(0, 0), p(24, 16)), 0, p(10, 0), p(10, 16));
  const house = addOpening(walls, 0, 'door', walls.floors[0].walls.find(({ a, b }) => a.x === 10 && b.x === 10).id, 8);
  assert.equal(named(buildPlanMarks({ house, floor: 0 }), 'Low walls').length, 0);
  const id = (x) => house.floors[0].walls.find(({ a, b }) => a.x === x && b.x === x).id;
  const low = setWallHeights(setWallHeights(house, 0, [id(10)], 3.5), 0, [id(24)], 12);
  const [marks] = named(buildPlanMarks({ house: low, floor: 0 }), 'Low walls');
  marks.geometry.computeBoundingBox();
  const { min, max } = marks.geometry.boundingBox;
  close(min.x, 9.75);
  close(max.x, 10.25);
  const { position } = marks.geometry.attributes;
  for (let i = 0; i < position.count; i += 1) assert.ok(Math.abs(position.getZ(i) - 8) >= 1.49, 'the doorway stays open');
});
