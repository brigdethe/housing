import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createHouse, pointOnWall } from '../src/house.js';
import { addOpening, addRoom, addStairs, addWall, copyOutsideWalls, flipDoor } from '../src/edits.js';
import { exampleHouse } from '../src/example.js';
import { buildHouse } from '../src/model/building.js';
import { buildPlanMarks, doorSwing, labelPlace } from '../src/plan-marks.js';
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
  assert.equal(named(first, 'Guide floor').length, 0);
  assert.equal(named(second, 'Guide floor').length, 1);
});

test('an empty house only has its grid', () => {
  const marks = buildPlanMarks({ house: createHouse(), floor: 1 });
  assert.deepEqual(marks.children.map((child) => child.name), ['Grid']);
  assert.equal(buildPlanMarks({ house: addRoom(createHouse(), 0, p(0, 0), p(5, 5)), floor: 0 }).children.length, 1);
});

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
