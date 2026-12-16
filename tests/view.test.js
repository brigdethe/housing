import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3 } from 'three';
import { buildHouse } from '../src/model/building.js';
import { exampleHouse } from '../src/example.js';
import { copyOutsideWalls, setRoof } from '../src/edits.js';
import { START, easeLift, fitFraming, framingAt, liftPose, planAt, project } from '../src/view.js';

// The expanded drawing palette includes the inset from the bottom edge.
const SIZES = [
  { width: 1280, height: 744, palette: 44 + 8 },
  { width: 820, height: 1124, palette: 36 + 8 },
  { width: 375, height: 756, palette: 80 + 6 },
];

test('lift goes from straight down to the 3D view', () => {
  const view = { azimuth: .56, polar: .96 };
  assert.deepEqual(liftPose(0, view), { azimuth: 0, polar: 0, heightScale: .001 });
  assert.deepEqual(liftPose(1, view), { ...view, heightScale: 1 });
  const polar = [0, .25, .5, .75, 1].map(t => liftPose(t, view).polar);
  assert.deepEqual(polar, [...polar].sort((a, b) => a - b));
});

test('lift starts flat from a view turned either way', () => {
  assert.deepEqual(liftPose(0, START), { azimuth: 0, polar: 0, heightScale: .001 });
  assert.deepEqual(liftPose(1, START), { ...START, heightScale: 1 });
});

test('the lift starts and stops gently', () => {
  assert.equal(easeLift(0), 0);
  assert.equal(easeLift(1), 1);
  assert.ok(easeLift(0.02) < 0.005 && easeLift(0.98) > 0.995);
});

test('flat, the plan is drawn with x to the right and z down', () => {
  const size = { width: 1000, height: 600 };
  const framing = { x: 10, y: 0, z: 5, scale: 20 };
  const pose = liftPose(0, START);
  assert.deepEqual(project({ x: 10, y: 0, z: 5 }, framing, pose, size), { x: 500, y: 300 });
  assert.deepEqual(project({ x: 12, y: 0, z: 6 }, framing, pose, size), { x: 540, y: 320 });
});

test('a screen point leads back to its plan point at any lift', () => {
  const size = { width: 1000, height: 600 };
  const framing = { x: 3, y: 2, z: -7, scale: 17 };
  for (const t of [0, 0.3, 0.7, 1]) {
    const pose = liftPose(t, START);
    const screen = project({ x: 11, y: 0, z: 4 }, framing, pose, size);
    const back = planAt(screen, framing, pose, size);
    assert.ok(Math.hypot(back.x - 11, back.z - 4) < 1e-9, `lift ${t}`);
  }
});

test('lifting starts and ends exactly at the two framings', () => {
  const box = new Box3().setFromObject(buildHouse(exampleHouse()));
  const [flat, solid] = [{ x: 3, y: 0, z: 4, scale: 90 }, { x: 18, y: 4, z: 12, scale: 12 }];
  const shown = (point, t) =>
    project(point, framingAt(t, { flat, solid }, box, START, SIZES[0]), liftPose(t, START), SIZES[0]);
  for (const [t, end] of [[0, flat], [1, solid]]) {
    assert.deepEqual(framingAt(t, { flat, solid }, box, START, SIZES[0]), end);
    // Nothing jumps just beside the end either.
    for (const point of [{ x: 0, y: 0, z: 0 }, { x: 36, y: 0, z: 24 }]) {
      const [there, beside] = [shown(point, t), shown(point, Math.abs(t - 1e-5))];
      assert.ok(Math.hypot(there.x - beside.x, there.y - beside.y) < 0.2, `beside ${t}`);
    }
  }
});

test('lifting keeps the house in view however the drawing was moved', () => {
  const size = SIZES[0];
  const box = new Box3().setFromObject(buildHouse(exampleHouse()));
  const solid = fitFraming(box, liftPose(1, START), size);
  // Zoomed in on a corner, and zoomed out with the house in a corner of the canvas.
  for (const flat of [{ x: 0, y: 0, z: 0, scale: 200 }, { x: 150, y: 0, z: 80, scale: 4 }]) {
    for (let t = 0; t <= 1; t += 0.05) {
      const pose = liftPose(t, START);
      const { x, y } = project({ x: 0, y: 0, z: 0 }, framingAt(t, { flat, solid }, box, START, size), pose, size);
      assert.ok(x > -20 && x < size.width + 20 && y > -20 && y < size.height + 20, `${flat.scale} at ${t}: ${x}, ${y}`);
    }
  }
});

test('the whole house stays on screen through the lift', () => {
  for (const house of [exampleHouse(), setRoof(copyOutsideWalls(exampleHouse()), 'gable')]) {
    const box = new Box3().setFromObject(buildHouse(house));
    for (const size of SIZES) {
      const lowerLimit = size.height - size.palette - 16;
      const [flat, solid] = [0, 1].map((t) => fitFraming(box, liftPose(t, START), size));
      for (let t = 0; t <= 1.0001; t += 0.05) {
        const pose = liftPose(Math.min(t, 1), START);
        const framing = framingAt(Math.min(t, 1), { flat, solid }, box, START, size);
        for (let i = 0; i < 8; i += 1) {
          const corner = new Vector3(...['x', 'y', 'z'].map((axis, n) => ((i >> n) & 1 ? box.max : box.min)[axis]));
          corner.y *= pose.heightScale;
          const { x, y } = project(corner, framing, pose, size);
          assert.ok(x > 24 && x < size.width - 24 && y > 48 && y <= lowerLimit + 1e-6, `${size.width} at ${t}: ${x}, ${y}`);
        }
      }
    }
  }
});
