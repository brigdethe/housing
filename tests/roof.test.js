import { addFloor } from '../src/edits.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Triangle, Vector3 } from 'three';
import polygonClipping from 'polygon-clipping';
import { createHouse } from '../src/house.js';
import { addRoom, addWall, copyOutsideWalls, setRoof } from '../src/edits.js';
import { exampleHouse } from '../src/example.js';
import { buildHouse, disposeModel } from '../src/model/building.js';
import { buildRoof, effectiveRoof, roofProblem } from '../src/model/roof.js';
import { assertFilled, bottom, close, firstHit, isPartOf, meshes, p, randomHouses, segments, top } from './model-helpers.js';

const DOWN = [0, -1, 0];
const SLOPED = ['gable', 'hip'];
const STYLES = ['flat', ...SLOPED];
const heightAt = (model, x, z) => firstHit(model, [x, 60, z], DOWN)?.point.y;
const spanOf = (object) => {
  const { min, max } = new Box3().setFromObject(object, true);
  return [min.x, max.x, min.z, max.z];
};
const closeAll = (actual, expected) => {
  assert.equal(actual.length, expected.length);
  expected.forEach((value, i) => close(actual[i], value));
};
const loop = (house, floor, corners) =>
  corners.reduce((made, a, i) => addWall(made, floor, a, corners[(i + 1) % corners.length]), house);

// A 20 by 10 ft house turned so its long side runs along (4, 3).
const TURNED = [p(6, 0), p(22, 12), p(16, 20), p(0, 8)];
const turnedHouse = () => loop(createHouse(), 0, TURNED);
// The point this far along and across the turned house from its middle.
const turnedPoint = (along, across) => [11 + along * 0.8 - across * 0.6, 10 + along * 0.6 + across * 0.8];
const lShape = () => addRoom(addRoom(createHouse(), 0, p(0, 0), p(20, 10)), 0, p(0, 10), p(8, 24));
const partlyCovered = () => addRoom(exampleHouse(), 1, p(0, 0), p(20, 24));

// Pairs of lines that run over each other for some distance.
function doubled(lines, others = lines) {
  const found = [];
  lines.forEach(([a, b], i) => {
    const length = a.distanceTo(b);
    const way = b.clone().sub(a).divideScalar(length);
    for (const [c, d] of others === lines ? lines.slice(i + 1) : others) {
      const ends = [c, d].map((q) => ({ along: q.clone().sub(a).dot(way), q }));
      if (ends.some(({ along, q }) => a.clone().addScaledVector(way, along).distanceTo(q) > 1e-3)) continue;
      const [from, to] = ends.map(({ along }) => along).sort((s, t) => s - t);
      if (Math.min(to, length) - Math.max(from, 0) > 1e-3) found.push([a, b, c, d]);
    }
  });
  return found;
}
const hasLine = (lines, a, b) => lines.some(([c, d]) =>
  [[c, d], [d, c]].some(([from, to]) => from.distanceTo(new Vector3(...a)) < 1e-3 && to.distanceTo(new Vector3(...b)) < 1e-3));

test('a sloped roof falls back to flat when the house is reshaped', () => {
  const gable = setRoof(exampleHouse(), 'gable');
  assert.equal(effectiveRoof(gable), 'gable');
  const reshaped = addRoom(gable, 0, { x: 36, z: 0 }, { x: 46, z: 10 });
  assert.equal(roofProblem(reshaped, 'gable'), 'shape');
  assert.equal(roofProblem(reshaped, 'flat'), null);
  assert.equal(effectiveRoof(reshaped), 'flat');
  assert.equal(reshaped.roof, 'gable');
  assert.equal(top(buildRoof(reshaped)), 9.5);
});

test('open walls cannot hold a roof', () => {
  const open = addWall(createHouse(), 0, { x: 0, z: 0 }, { x: 10, z: 0 });
  for (const style of STYLES) {
    assert.equal(roofProblem(open, style), 'open');
    assert.equal(effectiveRoof(setRoof(open, style)), 'none');
    assert.equal(buildRoof(setRoof(open, style)), null);
  }
  assert.equal(roofProblem(createHouse(), 'gable'), 'open');
});

test('choosing no roof is never a problem', () => {
  for (const house of [createHouse(), exampleHouse(), lShape()]) {
    assert.equal(roofProblem(house, 'none'), null);
    assert.equal(effectiveRoof(house), 'none');
    assert.equal(buildRoof(house), null);
  }
});

test('ridge height follows the shorter side', () => {
  for (const style of SLOPED) assert.equal(top(buildRoof(setRoof(exampleHouse(), style))), 15.625);
});

test('a gable slopes from its long walls and keeps its ridge to the ends', () => {
  const roof = buildRoof(setRoof(exampleHouse(), 'gable'));
  closeAll(spanOf(roof), [-1.25, 37.25, -1.25, 25.25]);
  assert.equal(bottom(roof), 8.5);
  for (const x of [-1.2, 18, 37.2]) {
    close(heightAt(roof, x, 12), 15.625);
    close(heightAt(roof, x, 4), 11.625);
    close(heightAt(roof, x, 20), 11.625);
  }
  // The underside passes through the outer top edge of the wall.
  for (const z of [-0.25, 24.25]) close(firstHit(roof, [18, 0, z], [0, 1, 0]).point.y, 9);
  const lines = segments(roof);
  assert.ok(hasLine(lines, [-1.25, 15.625, 12], [37.25, 15.625, 12]));
});

test('a hip slopes from all four walls', () => {
  const roof = buildRoof(setRoof(exampleHouse(), 'hip'));
  closeAll(spanOf(roof), [-1.25, 37.25, -1.25, 25.25]);
  assert.equal(bottom(roof), 8.5);
  for (const x of [12.1, 18, 23.9]) close(heightAt(roof, x, 12), 15.625);
  for (const [x, z] of [[4, 12], [32, 12], [18, 4], [18, 20]]) close(heightAt(roof, x, z), 11.625);
  for (const [x, z] of [[18, -0.25], [18, 24.25], [-0.25, 12], [36.25, 12]]) close(firstHit(roof, [x, 0, z], [0, 1, 0]).point.y, 9);
  const lines = segments(roof);
  assert.ok(hasLine(lines, [12, 15.625, 12], [24, 15.625, 12]));
  for (const [x, ridge] of [[-1.25, 12], [37.25, 24]]) {
    for (const z of [-1.25, 25.25]) assert.ok(hasLine(lines, [x, 9, z], [ridge, 15.625, 12]));
  }
});

test('gable ends are closed flush with the wall', () => {
  const model = buildHouse(setRoof(exampleHouse(), 'gable'));
  for (const [y, z] of [[9.1, 0.5], [9.1, 23.5], [12, 12], [15, 12], [12, 7]]) {
    close(firstHit(model, [60, y, z], [-1, 0, 0]).point.x, 36.25);
    close(firstHit(model, [-60, y, z], [1, 0, 0]).point.x, -0.25);
  }
  close(firstHit(model, [60, 8, 12], [-1, 0, 0]).point.x, 36.25);
});

test('a square house has a pointed hip, and a gable ridge along x', () => {
  const square = addRoom(createHouse(), 0, p(0, 0), p(10, 10));
  const hip = buildRoof(setRoof(square, 'hip'));
  close(top(hip), 12.125);
  const peaks = segments(hip).flat().filter((q) => q.y > 12.12);
  assert.equal(peaks.length, 4);
  for (const peak of peaks) assert.ok(peak.distanceTo(new Vector3(5, 12.125, 5)) < 1e-4);
  const gable = buildRoof(setRoof(square, 'gable'));
  for (const x of [-1, 5, 11]) close(heightAt(gable, x, 5), 12.125);
  close(heightAt(gable, 5, 1), 10.125);
});

test('the ridge runs along z when that side is longer', () => {
  const house = addRoom(createHouse(), 0, p(0, 0), p(10, 20));
  for (const style of SLOPED) {
    const roof = buildRoof(setRoof(house, style));
    for (const z of [5.1, 14.9]) close(heightAt(roof, 5, z), 12.125);
    close(heightAt(roof, 1, 10), 10.125);
  }
});

test('the roof turns with a rotated rectangle', () => {
  for (const style of SLOPED) {
    const house = setRoof(turnedHouse(), style);
    assert.equal(effectiveRoof(house), style);
    const roof = buildRoof(house);
    const at = (along, across) => heightAt(roof, ...turnedPoint(along, across));
    close(top(roof), 12.125);
    for (const along of [-4.9, 0, 4.9]) {
      close(at(along, 0), 12.125);
      for (const across of [-4, 4]) close(at(along, across), 10.125);
    }
    close(at(11.2, 0), style === 'gable' ? 12.125 : 9.025);
    assert.equal(at(11.3, 0), undefined);
    assert.equal(at(0, 6.3), undefined);
    close(at(0, 6.2), 9.025);
  }
});

test('a rectangle is judged with a small tolerance', () => {
  const nearly = loop(createHouse(), 0, [p(0, 0), p(20, 0.02), p(20.02, 10), p(0, 10)]);
  const slanted = loop(createHouse(), 0, [p(0, 0), p(20, 0), p(21, 10), p(1, 10)]);
  const trapezium = loop(createHouse(), 0, [p(0, 0), p(20, 0), p(19, 10), p(1, 10)]);
  const triangle = loop(createHouse(), 0, [p(0, 0), p(20, 0), p(10, 10)]);
  assert.equal(roofProblem(nearly, 'hip'), null);
  for (const house of [slanted, trapezium, triangle]) assert.equal(roofProblem(house, 'hip'), 'shape');
});

test('separate rectangular houses each get a gable', () => {
  const house = setRoof(addRoom(addRoom(createHouse(), 0, p(0, 0), p(20, 10)), 0, p(30, 0), p(42, 30)), 'gable');
  assert.equal(effectiveRoof(house), 'gable');
  const roof = buildRoof(house);
  close(heightAt(roof, 10, 5), 12.125);
  close(heightAt(roof, 36, 25), 9 + 6.25 / 2 + 0.5);
  assert.equal(heightAt(roof, 25, 5), undefined);
  for (const [x, z] of [[2, 5], [18, 5], [36, 2], [36, 28]]) close(heightAt(roof, x, z), x < 25 ? 12.125 : 12.625);
});

test('one L-shape makes every sloped roof flat', () => {
  const house = addRoom(lShape(), 0, p(40, 0), p(60, 10));
  for (const style of SLOPED) {
    assert.equal(roofProblem(house, style), 'shape');
    const roof = buildRoof(setRoof(house, style));
    close(heightAt(roof, 50, 5), 9.5);
    close(heightAt(roof, 4, 20), 9.5);
    assert.equal(heightAt(roof, 15, 20), undefined);
  }
});

test('a flat roof covers the house out to the wall faces', () => {
  const roof = buildRoof(setRoof(exampleHouse(), 'flat'));
  closeAll(spanOf(roof), [-0.25, 36.25, -0.25, 24.25]);
  assert.deepEqual([bottom(roof), top(roof)], [9, 9.5]);
});

test('a two-floor house has its roof on Floor 2', () => {
  for (const style of STYLES) {
    const roof = buildRoof(setRoof(copyOutsideWalls(exampleHouse()), style));
    assert.equal(top(roof), style === 'flat' ? 19.5 : 25.625);
    assert.equal(bottom(roof), style === 'flat' ? 19 : 18.5);
    if (style !== 'flat') close(firstHit(roof, [18, 12, -0.25], [0, 1, 0]).point.y, 19);
  }
});

test('walls on Floor 2 that enclose nothing leave the roof on Floor 1', () => {
  const house = addWall(exampleHouse(), 1, p(4, 4), p(14, 4));
  assert.equal(effectiveRoof(setRoof(house, 'gable')), 'gable');
  assert.equal(top(buildRoof(setRoof(house, 'gable'))), 15.625);
  assert.equal(top(buildRoof(setRoof(house, 'flat'))), 9.5);
});

test('floor 1 is covered where it sticks out past floor 2', () => {
  for (const style of STYLES) {
    const roof = buildRoof(setRoof(partlyCovered(), style));
    const hit = firstHit(roof, [30, 60, 12], DOWN);
    assert.ok(Math.abs(hit.point.y - 9.5) < 0.01);
    // It starts at Floor 2's outer wall face and leaves out the part below Floor 2.
    const [low] = meshes(roof).filter((mesh) => top(mesh) === 9.5);
    closeAll(spanOf(low), [20.25, 36.25, -0.25, 24.25]);
  }
});

test('leftovers narrower than a wall get no roof', () => {
  const lowRoofs = (cornerA, cornerB) => {
    const house = addRoom(addRoom(addFloor(createHouse()), 0, p(0, 0), p(30, 20)), 1, cornerA, cornerB);
    return meshes(buildRoof(setRoof(house, 'flat'))).filter((mesh) => top(mesh) === 9.5);
  };
  assert.equal(lowRoofs(p(0, 0), p(30, 20)).length, 0);
  // All the way round.
  assert.equal(lowRoofs(p(0.3, 0.3), p(29.7, 19.7)).length, 0);
  // Beside a part that stays.
  const [beside] = lowRoofs(p(0, 0.3), p(20, 20));
  closeAll(spanOf(beside), [20.25, 30.25, -0.25, 20.25]);
  assert.equal(heightAt(beside, 10, -0.1), undefined);
  // As wide as a wall.
  const [wide] = lowRoofs(p(0, 0.5), p(30, 20));
  closeAll(spanOf(wide), [-0.25, 30.25, -0.25, 0.25]);
});

test('a low roof keeps its sharp corners', () => {
  const corners = [p(0, 0), p(30, 0), p(0, 20)];
  const house = addRoom(loop(addFloor(createHouse()), 0, corners), 1, p(2, 2), p(8, 8));
  const roof = buildRoof(setRoof(house, 'flat'));
  const slab = buildHouse(house).getObjectByName('Floor 1').children[0];
  const [low] = meshes(roof).filter((mesh) => top(mesh) === 9.5);
  closeAll(spanOf(low), spanOf(slab));
  assert.equal(heightAt(low, 5, 5), undefined);
});

test('nothing but the roof is seen from above', () => {
  const houses = [exampleHouse(), turnedHouse(), copyOutsideWalls(exampleHouse()), partlyCovered(), lShape()];
  for (const house of houses) {
    for (const style of STYLES) {
      const model = buildHouse(setRoof(house, style));
      const [left, right, back, front] = spanOf(model.getObjectByName('Floor 1'));
      for (let x = left + 0.07; x < right; x += 0.45) {
        for (let z = back + 0.07; z < front; z += 0.45) {
          const hit = firstHit(model, [x, 60, z], DOWN);
          assert.ok(!hit || isPartOf(hit.object, 'Roof'), `${style} at ${x}, ${z}`);
        }
      }
    }
  }
});

test('no line is drawn twice along a roof', () => {
  const garden = addWall(lShape(), 0, p(20, 5), p(30, 5));
  const houses = [exampleHouse(), turnedHouse(), copyOutsideWalls(exampleHouse()), partlyCovered(), garden];
  for (const house of houses) {
    for (const style of STYLES) {
      const model = buildHouse(setRoof(house, style));
      const roof = segments(model.getObjectByName('Roof'));
      assert.deepEqual(doubled(roof), []);
      const others = model.children.filter((child) => child.name !== 'Roof').flatMap(segments);
      assert.deepEqual(doubled(roof, others), []);
    }
  }
});

test('a flat roof is outlined where a wall runs on past the house', () => {
  const house = setRoof(addWall(lShape(), 0, p(20, 5), p(30, 5)), 'flat');
  const lines = segments(buildRoof(house)).filter((ends) => ends.every((q) => q.y === 9));
  assert.equal(lines.length, 1);
  assert.ok(hasLine(lines, [20.25, 9, 4.75], [20.25, 9, 5.25]));
});

test('roof surfaces face outwards', () => {
  for (const style of SLOPED) {
    for (const house of [exampleHouse(), turnedHouse()]) {
      const roof = buildRoof(setRoof(house, style));
      const middle = new Box3().setFromObject(roof).getCenter(new Vector3());
      const { position } = meshes(roof)[0].geometry.attributes;
      let volume = 0;
      for (let i = 0; i < position.count; i += 3) {
        const face = new Triangle().setFromAttributeAndIndices(position, i, i + 1, i + 2);
        const normal = face.getNormal(new Vector3());
        assert.ok(face.getArea() > 0);
        volume += (face.a.clone().sub(middle).dot(normal) * face.getArea()) / 3;
      }
      // Half a foot thick everywhere, measured straight up.
      const [long, wide] = house.floors[0].walls.length === 4 ? [22.5, 12.5] : [38.5, 26.5];
      close(volume, long * wide * 0.5, 0.01);
    }
  }
});

test('the house only shows a roof with both floors, when it has one', () => {
  const house = setRoof(exampleHouse(), 'gable');
  const names = (data, show) => buildHouse(data, { show }).children.map((child) => child.name);
  assert.deepEqual(names(house, 'both'), ['Floor 1', 'Floor 2', 'Stairs', 'Roof']);
  assert.ok(!names(house, '1').includes('Roof'));
  assert.ok(!names(house, '2').includes('Roof'));
  assert.ok(!names(exampleHouse(), 'both').includes('Roof'));
  assert.ok(!names(setRoof(createHouse(), 'hip'), 'both').includes('Roof'));
});

test('a low roof still builds when joining fails', (t) => {
  const house = setRoof(partlyCovered(), 'gable');
  const fail = () => { throw new Error('Unable to complete output ring'); };
  for (const name of ['union', 'difference']) t.mock.method(polygonClipping, name, fail);
  const model = buildHouse(house);
  close(heightAt(model, 30, 12), 9.5);
  close(heightAt(model, 10, 12), 19 + 10.25 / 2 + 0.5);
});

test('200 random houses take every roof', () => {
  const seen = new Set();
  const check = (house) => {
    for (const style of STYLES) {
      const roof = buildRoof(setRoof(house, style));
      const shown = effectiveRoof(setRoof(house, style));
      seen.add(`${style} as ${shown}`);
      assert.equal(Boolean(roof), shown !== 'none');
      roof?.updateMatrixWorld(true);
      roof?.traverse((object) => {
        assert.ok(object.matrixWorld.elements.every(Number.isFinite));
        for (const { array } of Object.values(object.geometry?.attributes ?? {})) assert.ok(array.every(Number.isFinite));
      });
      if (roof && shown === 'flat') for (const { geometry } of meshes(roof)) assertFilled(geometry);
      if (roof) disposeModel(roof);
    }
  };
  for (const { house } of randomHouses(Number(process.env.RANDOM_HOUSES ?? 200))) check(house);
  for (let run = 0; run < 100; run += 1) {
    const [turn, long, wide] = [run * 0.37, 4 + (run % 13), 4 + (run % 7)];
    const corner = (along, across) =>
      p(20 + along * Math.cos(turn) - across * Math.sin(turn), 20 + along * Math.sin(turn) + across * Math.cos(turn));
    const house = loop(createHouse(), 0, [corner(-long, -wide), corner(long, -wide), corner(long, wide), corner(-long, wide)]);
    assert.equal(effectiveRoof(setRoof(house, 'hip')), 'hip', `turned by ${turn}`);
    check(house);
  }
  for (const way of ['flat as flat', 'gable as gable', 'gable as flat', 'hip as hip', 'hip as flat', 'hip as none']) assert.ok(seen.has(way), way);
});
