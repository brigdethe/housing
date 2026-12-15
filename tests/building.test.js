import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Path, Shape, ShapeUtils, Triangle, Vector2, Vector3 } from 'three';
import polygonClipping from 'polygon-clipping';
import { SIZES, createHouse, pointOnWall } from '../src/house.js';
import {
  addOpening, addRoom, addStairs, addWall, copyOutsideWalls, flipDoor, moveStairs, moveWall, moveWallEnd, removePart, rotateStairs,
} from '../src/edits.js';
import { nearestOnLine } from '../src/walls.js';
import { exampleHouse } from '../src/example.js';
import { buildHouse, disposeModel, fromRings, outerArea, raise, stairFootprint, toRings } from '../src/model/building.js';
import { glass, ink, outlined, white } from '../src/model/ink.js';
import { bottom, firstHit, isPartOf, named, top } from './model-helpers.js';

const p = (x, z) => ({ x, z });
const DOWN = [0, -1, 0];
const close = (actual, expected, gap = 1e-4) => assert.ok(Math.abs(actual - expected) <= gap, `${actual} is not ${expected}`);
const meshes = (model) => {
  const found = [];
  model.traverse((object) => object.isMesh && found.push(object));
  return found;
};
const centreOf = (model, name) => {
  model.updateMatrixWorld(true);
  return new Box3().setFromObject(named(model, name)[0]).getCenter(new Vector3());
};
const heightAt = (model, x, z) => firstHit(model, [x, 60, z], DOWN)?.point.y;
const doorOn = (a, b, offset = 5) => addOpening(addWall(createHouse(), 0, a, b), 0, 'door', 'w1', offset);
const windowOn = (a, b) => addOpening(addWall(createHouse(), 0, a, b), 0, 'window', 'w1', 5);

// Every line segment of an object's own lines, as [start, end] in world space.
function segments(object) {
  const found = [];
  object.updateMatrixWorld(true);
  object.traverse((line) => {
    if (!line.isLineSegments) return;
    const { position } = line.geometry.attributes;
    for (let i = 0; i < position.count; i += 2) {
      found.push([0, 1].map((n) => new Vector3().fromBufferAttribute(position, i + n).applyMatrix4(line.matrixWorld)));
    }
  });
  return found;
}
const uprights = (object) => segments(object).filter(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z) < 1e-6);

test('levels sit at the right heights', () => {
  const model = buildHouse(copyOutsideWalls(exampleHouse()), {});
  assert.equal(top(model.getObjectByName('Floor 1')), 9);
  assert.equal(bottom(model.getObjectByName('Floor 1')), -0.5);
  assert.equal(bottom(model.getObjectByName('Floor 2')), 9);
  assert.equal(top(model.getObjectByName('Floor 2')), 19);
  close(heightAt(model, 10, 12), 10);
});

test('stairs open a hole in the floor above', () => {
  const plain = copyOutsideWalls(exampleHouse());
  assert.ok(firstHit(buildHouse(plain, { show: '2' }), [10, 30, 12], DOWN));
  assert.equal(firstHit(buildHouse(addStairs(plain, p(10, 12)), { show: '2' }), [10, 30, 12], DOWN), undefined);
});

// The area of a raised plan three ways: its top, its bottom, and the area its sides
// enclose, which doesn't depend on how the top and bottom were filled in.
function planAreas(geometry) {
  const { position } = geometry.attributes;
  const height = new Box3().setFromBufferAttribute(position).getSize(new Vector3()).y;
  const areas = { top: 0, bottom: 0, enclosed: 0 };
  for (let i = 0; i < position.count; i += 3) {
    const face = new Triangle().setFromAttributeAndIndices(position, i, i + 1, i + 2);
    if (face.getArea() === 0) continue;
    const normal = face.getNormal(new Vector3());
    if (normal.y > 0.5) areas.top += face.getArea();
    else if (normal.y < -0.5) areas.bottom += face.getArea();
    else areas.enclosed += (face.getMidpoint(new Vector3()).dot(normal) * face.getArea()) / (2 * height);
  }
  return areas;
}
function assertFilled(geometry) {
  const { top: above, bottom: below, enclosed } = planAreas(geometry);
  assert.ok(enclosed > 0);
  close(above, enclosed, 0.02);
  close(below, enclosed, 0.02);
}
// The slabs and walls of a model, without doors, windows and fillers.
const raised = (model) => model.children
  .filter((child) => child.name.startsWith('Floor'))
  .flatMap((floor) => floor.children.filter((child) => child.isMesh && !model.userData.fillers.includes(child)));

// The middle of every level line of an object at one height, as [x, z] text.
const levelLines = (object, y) => segments(object)
  .filter((ends) => ends.every((end) => Math.abs(end.y - y) < 1e-6))
  .map(([a, b]) => [(a.x + b.x) / 2, (a.z + b.z) / 2].map((n) => n.toFixed(3)).join());
const span = ({ min, max }) => [min.x, max.x, min.z, max.z];

test('slabs reach the outer wall faces', () => {
  const model = buildHouse(copyOutsideWalls(exampleHouse()));
  for (const name of ['Floor 1', 'Floor 2']) {
    const [slab] = model.getObjectByName(name).children;
    assert.deepEqual(span(new Box3().setFromObject(slab)), [-0.25, 36.25, -0.25, 24.25]);
  }
  for (const y of [-0.25, 4, 9.5, 14]) close(firstHit(model, [2, y, 40], [0, 0, -1]).point.z, 24.25);
  // One line round the outside at each level of each floor.
  for (const name of ['Door', 'Window']) for (const part of named(model, name)) part.removeFromParent();
  for (const [name, levels] of [['Floor 1', [-0.5, 0, 9]], ['Floor 2', [9, 10, 19]]]) {
    for (const y of levels) {
      const lines = levelLines(model.getObjectByName(name), y);
      assert.equal(new Set(lines).size, lines.length);
      assert.equal(lines.filter((line) => line === '18.000,24.250').length, 1, `${name} at ${y}`);
    }
  }
});

test('loose walls and dividers add no slab', () => {
  const house = addRoom(createHouse(), 0, p(0, 0), p(20, 10));
  const plain = outerArea(house.floors[0].walls);
  assert.deepEqual(plain.map((rings) => rings.length), [1]);
  for (const [a, b] of [[p(20, 4), p(30, 4)], [p(20, 0), p(30, 0)], [p(10, 0), p(10, 10)], [p(40, 0), p(50, 0)]]) {
    const more = addWall(house, 0, a, b);
    const [slab] = buildHouse(more).getObjectByName('Floor 1').children;
    assert.deepEqual(span(new Box3().setFromObject(slab)), [-0.25, 20.25, -0.25, 10.25]);
    assert.deepEqual(polygonClipping.xor(plain, outerArea(more.floors[0].walls)), []);
  }
  assert.deepEqual(outerArea(addWall(createHouse(), 0, p(0, 0), p(9, 0)).floors[0].walls), []);
});

test('outer faces line up at odd angles, with loose walls at the corners', () => {
  const corners = [p(0, 0), p(14, -4), p(24, 6), p(17, 20), p(3, 16)];
  let house = corners.reduce((made, a, i) => addWall(made, 0, a, corners[(i + 1) % 5]), createHouse());
  house = copyOutsideWalls(house);
  house = addWall(house, 0, p(7, -2), p(10, 18));
  house = addWall(house, 0, p(24, 6), p(31, 2));
  house = addWall(house, 0, p(3, 16), p(1, 24));
  const model = buildHouse(house);
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 5];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const [x, z] = [(b.x - a.x) / length, (b.z - a.z) / length];
    // From 2 ft outside, at every level, the house starts half a wall before the centre line.
    for (const y of [-0.25, 4, 9.5, 14]) {
      for (const along of [5, length - 5]) close(firstHit(model, [a.x + x * along + z * 2, y, a.z + z * along - x * 2], [-z, 0, x]).distance, 1.75);
    }
  });
  // No corner of a slab shows past the walls standing on it.
  const [[outside]] = outerArea(house.floors[0].walls);
  for (const [x, z] of outside) close(heightAt(buildHouse(house, { show: '1' }), x * 0.9999 + 0.0012, z * 0.9999 + 0.0008), 9);
});

test('each door and window appears once', () => {
  const house = exampleHouse(), model = buildHouse(house, {});
  const count = (type) => house.floors[0].openings.filter((o) => o.type === type).length;
  assert.equal(named(model, 'Door').length, count('door'));
  assert.equal(named(model, 'Window').length, count('window'));
});

test('a wall has no surface across its doorway', () => {
  const model = buildHouse(exampleHouse(), {});
  assert.ok(isPartOf(firstHit(model, [14, 4, 29], [0, 0, -1]).object, 'Door'));
  for (const door of named(model, 'Door')) door.removeFromParent();
  // With the doors gone, the ray crosses the room to the wall at the back.
  close(firstHit(model, [14, 4, 29], [0, 0, -1]).point.z, 0.25);
});

test('a wall has no surface across its window', () => {
  const model = buildHouse(exampleHouse(), {});
  assert.ok(isPartOf(firstHit(model, [6.7, 5.7, 29], [0, 0, -1]).object, 'Window'));
  for (const window of named(model, 'Window')) window.removeFromParent();
  assert.equal(firstHit(model, [10, 5, -5], [0, 0, 1]).point.z > 20, true);
});

test('open walls still stand, without a floor', () => {
  const model = buildHouse(addWall(createHouse(), 0, p(0, 0), p(10, 0)), {});
  assert.equal(top(model), 9);
  assert.equal(bottom(model), 0);
  const box = new Box3().setFromObject(model);
  assert.deepEqual([box.min.x, box.max.x, box.min.z, box.max.z], [-0.25, 10.25, -0.25, 0.25]);
});

test('an empty house has its groups and nothing in them', () => {
  const model = buildHouse(createHouse());
  assert.deepEqual(model.children.map((child) => [child.name, child.children.length]), [['Floor 1', 0], ['Floor 2', 0], ['Stairs', 0]]);
  assert.deepEqual(model.userData.fillers, []);
});

test('show picks the floors, and leaves stairs out of floor 2', () => {
  const house = addStairs(copyOutsideWalls(exampleHouse()), p(10, 12));
  const names = (show) => buildHouse(house, { show }).children.map((child) => child.name);
  assert.deepEqual(names('both'), ['Floor 1', 'Floor 2', 'Stairs']);
  assert.deepEqual(names('1'), ['Floor 1', 'Stairs']);
  assert.deepEqual(names('2'), ['Floor 2']);
});

test('the plan is not mirrored', () => {
  // An L: wide across the top (small z), narrow at the bottom left.
  const house = addRoom(addRoom(createHouse(), 0, p(0, 0), p(20, 10)), 0, p(0, 10), p(8, 24));
  const model = buildHouse(house);
  const box = new Box3().setFromObject(model);
  assert.deepEqual([box.min.x, box.max.x, box.min.z, box.max.z], [-0.25, 20.25, -0.25, 24.25]);
  close(heightAt(model, 15, 5), 0);
  close(heightAt(model, 4, 18), 0);
  assert.equal(heightAt(model, 15, 18), undefined);
  close(heightAt(model, 15, 10), 9);
});

test('only wall tops use the wall top colour', () => {
  const house = addOpening(copyOutsideWalls(exampleHouse()), 1, 'window', copyOutsideWalls(exampleHouse()).floors[1].walls[0].id, 8);
  const model = buildHouse(house);
  const { wallTop } = model.userData;
  const materialOf = (hit) => [hit.object.material].flat()[hit.face.materialIndex];
  const seen = (show, x, z) => {
    const part = buildHouse(house, { show });
    const hit = firstHit(part, [x, 60, z], DOWN);
    return [materialOf(hit) === part.userData.wallTop, hit.point.y];
  };
  assert.deepEqual(seen('1', 0, 3), [true, 9]);
  assert.deepEqual(seen('2', 0, 3), [true, 19]);
  // Above a door the wall carries on at the same height.
  assert.deepEqual(seen('1', 14, 24), [true, 9]);
  assert.deepEqual(seen('1', 10, 12), [false, 0]);
  assert.equal(materialOf(firstHit(model, [3, 4, 40], [0, 0, -1])), white);
  assert.equal(materialOf(firstHit(buildHouse(addWall(createHouse(), 0, p(0, 0), p(10, 0))), [5, -5, 0], [0, 1, 0])), white);
  // Below a window there is a ledge, not a wall top.
  for (const filler of model.userData.fillers) {
    const { max } = new Box3().setFromObject(filler);
    assert.equal([filler.material].flat().includes(wallTop), max.y === 9 || max.y === 19);
  }
  assert.notEqual(buildHouse(house).userData.wallTop, wallTop);
});

test('fillers close the wall above and below openings, without lines', () => {
  const model = buildHouse(exampleHouse());
  assert.equal(model.userData.fillers.length, 3 + 2 * 7);
  for (const filler of model.userData.fillers) assert.equal(segments(filler).length, 0);
  for (const y of [0.1, 2.9, 7.1, 8.9]) close(firstHit(model, [10, y, -5], [0, 0, 1]).point.z, -0.25);
  for (const y of [7.1, 8.9]) close(firstHit(model, [14, y, 29], [0, 0, -1]).point.z, 24.25);
});

test('wall lines ignore openings', () => {
  const plain = addWall(createHouse(), 0, p(0, 0), p(10, 0));
  const wallSegments = (house) => {
    const model = buildHouse(house);
    for (const name of ['Door', 'Window']) for (const part of named(model, name)) part.removeFromParent();
    return segments(model).length;
  };
  // Four around the bottom, four around the top and four uprights.
  assert.equal(wallSegments(plain), 12);
  assert.equal(wallSegments(doorOn(p(0, 0), p(10, 0))), 12);
  assert.equal(wallSegments(windowOn(p(0, 0), p(10, 0))), 12);
});

test('walls meeting at any angle close without a notch or a stub', () => {
  const half = SIZES.wallThickness / 2;
  for (let degrees = 15; degrees <= 345; degrees += 15) {
    if (degrees === 180) continue;
    for (const tilt of [0, 0.3]) {
      const end = (turn) => p(20 + 10 * Math.cos(turn), 20 + 10 * Math.sin(turn));
      const house = addWall(addWall(createHouse(), 0, p(20, 20), end(tilt)), 0, p(20, 20), end(tilt + (degrees * Math.PI) / 180));
      const model = buildHouse(house);
      for (let i = 0; i < 24; i += 1) {
        const turn = (i * Math.PI) / 12 + 0.01;
        close(heightAt(model, 20 + half * 0.97 * Math.cos(turn), 20 + half * 0.97 * Math.sin(turn)), 9);
      }
      // Two at each loose end, one inside the corner and one outside, or two where a sharp point is cut off.
      const sharp = Math.min(degrees, 360 - degrees) < 28;
      assert.equal(uprights(model).length, sharp ? 7 : 6, `${degrees} degrees`);
    }
  }
});

test('a wall passing a junction at an odd angle stays whole', () => {
  let house = addWall(createHouse(), 0, p(0, 0), p(17, 11));
  house = addWall(house, 0, pointOnWall(house.floors[0].walls[0], 9), p(16, -5));
  const model = buildHouse(house);
  assert.equal(house.floors[0].walls.length, 3);
  // Two at each of three ends, and the two inside corners at the junction.
  assert.equal(uprights(model).length, 8);
});

for (const [type, build] of [['Door', doorOn], ['Window', windowOn]]) {
  test(`a ${type.toLowerCase()} stays inside its opening on a wall at any angle`, () => {
    for (const [b, along] of [[p(10, 0), 'x'], [p(0, 10), 'z'], [p(-10, 0), 'x'], [p(0, -10), 'z']]) {
      const [part] = named(buildHouse(build(p(0, 0), b)), type);
      const { min, max } = new Box3().setFromObject(part, true);
      const across = along === 'x' ? 'z' : 'x';
      const width = SIZES[type.toLowerCase()].width;
      close(max[along] - min[along], width);
      close(Math.abs(max[along] + min[along]) / 2, 5);
      assert.ok(max[across] <= 0.4 + 1e-6 && min[across] >= -0.4 - 1e-6);
      close(max.y, 7);
      close(min.y, type === 'Door' ? 0 : 3);
    }
  });
}

test('openings on floor 2 stand on its floor', () => {
  const wall = addWall(createHouse(), 1, p(0, 0), p(10, 0));
  const box = (type) => new Box3().setFromObject(named(buildHouse(addOpening(wall, 1, type, 'w1', 5)), type === 'door' ? 'Door' : 'Window')[0]);
  close(box('door').min.y, 10);
  close(box('door').max.y, 17);
  close(box('window').min.y, 13);
  close(box('window').max.y, 17);
});

test('a window has glass between its bars', () => {
  const model = buildHouse(windowOn(p(0, 0), p(10, 0)));
  assert.equal(firstHit(model, [5.8, 5.8, 5], [0, 0, -1]).object.material, glass);
  assert.equal(glass.color.getHex(), 0xe3eef6);
  // One bar each way, crossing in the middle.
  assert.equal(firstHit(model, [5.8, 5, 5], [0, 0, -1]).object.material, white);
  assert.equal(firstHit(model, [5, 5.8, 5], [0, 0, -1]).object.material, white);
});

test('flipping a door swaps its handle and hinges', () => {
  const house = doorOn(p(0, 0), p(10, 0));
  const places = (model) => ['Handle', 'Hinge'].map((name) => Math.sign(centreOf(model, name).x - 5));
  assert.deepEqual(places(buildHouse(house)), [1, -1]);
  assert.deepEqual(places(buildHouse(flipDoor(house, 0, 'o2'))), [-1, 1]);
});

test('a door looks the same when its wall runs the other way and flip is swapped', () => {
  const there = buildHouse(doorOn(p(0, 0), p(10, 0), 4));
  const back = buildHouse(flipDoor(doorOn(p(10, 0), p(0, 0), 6), 0, 'o2'));
  for (const name of ['Handle', 'Hinge']) {
    const [one, other] = [there, back].map((model) => centreOf(model, name));
    assert.ok(one.distanceTo(other) < 1e-4);
  }
});

test('stairs climb away from the viewer, then turn clockwise', () => {
  // The uphill direction on the plan for each turn.
  const uphill = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  let house = addStairs(createHouse(), p(30, 20));
  for (const [x, z] of uphill) {
    const model = buildHouse(house);
    assert.equal(top(model), 10);
    assert.equal(bottom(model), 0);
    for (let step = 0; step < 16; step += 1) {
      const along = ((step + 0.5) / 16 - 0.5) * 12.5;
      close(heightAt(model, 30 + x * along, 20 + z * along), ((step + 1) * 10) / 16);
    }
    const box = new Box3().setFromObject(model);
    const corners = stairFootprint(house.stairs[0]);
    assert.equal(corners.length, 4);
    for (const axis of ['x', 'z']) {
      assert.equal(Math.min(...corners.map((c) => c[axis])), box.min[axis]);
      assert.equal(Math.max(...corners.map((c) => c[axis])), box.max[axis]);
    }
    assert.deepEqual([box.max.x - box.min.x, box.max.z - box.min.z], x === 0 ? [3, 12.5] : [12.5, 3]);
    house = rotateStairs(house, house.stairs[0].id);
  }
});

test('rings turn into shapes with holes', () => {
  const square = (from, to) => toRings([p(from, from), p(to, from), p(to, to), p(from, to)]);
  const [shape, ...rest] = fromRings(polygonClipping.difference(square(0, 10), square(2, 4)));
  assert.equal(rest.length, 0);
  assert.equal(shape.getPoints().length, 4);
  assert.equal(shape.holes.length, 1);
  assert.deepEqual(fromRings([]), []);
});

test('outlined adds a white surface with black edges', () => {
  const model = buildHouse(addStairs(createHouse(), p(0, 0)));
  const group = model.getObjectByName('Stairs');
  const mesh = outlined(group, group.children[0].geometry, [1, 2, 3]);
  assert.equal(mesh.parent, group);
  assert.deepEqual(mesh.position.toArray(), [1, 2, 3]);
  assert.equal(mesh.material, white);
  assert.equal(white.color.getHex(), 0xffffff);
  assert.equal(white.polygonOffset, true);
  assert.equal(mesh.children[0].material, ink);
  assert.equal(ink.color.getHex(), 0x171717);
});

test('disposing frees geometry and the wall top colour, but not shared colours', () => {
  const model = buildHouse(addStairs(copyOutsideWalls(exampleHouse()), p(10, 12)));
  const geometries = new Set();
  model.traverse((object) => object.geometry && geometries.add(object.geometry));
  const freed = new Set();
  const listen = (item) => item.addEventListener('dispose', () => freed.add(item));
  [...geometries, model.userData.wallTop, white, ink, glass].forEach(listen);
  disposeModel(model);
  assert.ok([...geometries, model.userData.wallTop].every((item) => freed.has(item)));
  assert.ok([white, ink, glass].every((item) => !freed.has(item)));

  const empty = buildHouse(createHouse());
  listen(empty.userData.wallTop);
  disposeModel(empty);
  assert.ok(freed.has(empty.userData.wallTop));
});

test('when joining fails, walls are drawn one by one', (t) => {
  const house = addStairs(copyOutsideWalls(exampleHouse()), p(10, 12));
  const fail = () => { throw new Error('Unable to complete output ring'); };
  for (const name of ['union', 'difference']) t.mock.method(polygonClipping, name, fail);
  const model = buildHouse(house);
  assert.equal(top(model.getObjectByName('Floor 2')), 19);
  close(heightAt(model, 0, 12), 19);
  close(heightAt(model, 10, 12), 10);
  assert.ok(isPartOf(firstHit(model, [14, 4, 29], [0, 0, -1]).object, 'Door'));
  for (const door of named(model, 'Door')) door.removeFromParent();
  close(firstHit(model, [14, 4, 29], [0, 0, -1]).point.z, 0.25);
});

test('wall tops leave rooms open when rooms and slanted walls overlap', () => {
  let house = addWall(createHouse(), 0, p(24.5, 28.5), p(6.5, 18));
  house = addWall(house, 0, p(7.5, 0.5), p(6, 28));
  house = addRoom(house, 0, p(12, 24.5), p(21, 3.5));
  house = addRoom(house, 0, p(10.5, 4.5), p(15.5, 27.5));
  house = addRoom(house, 0, p(31, 18.5), p(7, 10.5));
  const model = buildHouse(house);
  assert.equal(raised(model).length, 2);
  for (const { geometry } of raised(model)) assertFilled(geometry);
  const { walls } = house.floors[0];
  for (let x = 5; x <= 32; x += 0.5) {
    for (let z = 0; z <= 29; z += 0.5) {
      // Corners reach at most four half thicknesses from a junction.
      const gap = Math.min(...walls.map((w) => nearestOnLine(p(x, z), w.a, w.b).gap));
      const height = heightAt(model, x, z);
      if (gap > 1) assert.ok(height === undefined || height < 0.01, `${x}, ${z} is covered`);
    }
  }
});

test('a raised plan is filled correctly even when triangles come out wrong', (t) => {
  const square = (from, to) => [[from, from], [to, from], [to, to], [from, to]].map(([x, y]) => new Vector2(x, y));
  const shape = new Shape([[0, 0], [12, 2], [10, 11], [1, 9]].map(([x, y]) => new Vector2(x, y)));
  shape.holes = [new Path(square(2, 4)), new Path(square(6, 8).reverse())];
  const triangulate = ShapeUtils.triangulateShape;
  const coversHoles = (outside) => triangulate(outside, []);
  const check = () => {
    const geometry = raise([shape], 3, 5);
    assertFilled(geometry);
    close(planAreas(geometry).top, 95.5 - 8, 0.02);
    const { min, max } = new Box3().setFromBufferAttribute(geometry.attributes.position);
    assert.deepEqual([min.y, max.y], [3, 5]);
  };
  check();
  const mocked = t.mock.method(ShapeUtils, 'triangulateShape', coversHoles);
  check();
  assert.equal(mocked.mock.callCount(), 2);
  mocked.mock.restore();
  // Only the first try goes wrong.
  t.mock.method(ShapeUtils, 'triangulateShape', triangulate).mock.mockImplementationOnce(coversHoles);
  check();
});

test('200 random houses build without a broken number or a failed join', (t) => {
  const joins = ['union', 'difference'].map((name) => t.mock.method(polygonClipping, name));
  let seed = 23;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const point = () => p(Math.round(random() * 60) / 2, Math.round(random() * 60) / 2);
  const anywhere = () => p(random() * 30, random() * 30);
  const shift = () => Math.round(random() * 24 - 12) / 2;
  const runs = Number(process.env.RANDOM_HOUSES ?? 200);
  for (let run = 0; run < runs; run += 1) {
    let house = run % 4 ? createHouse() : exampleHouse();
    // Half the plans are drawn only, mixing rooms and walls at any angle.
    const drawn = run % 2 ? 4 + Math.floor(random() * 9) : 0;
    for (let step = 0; step < drawn; step += 1) house = (random() < 0.5 ? addRoom : addWall)(house, 0, point(), point());
    if (drawn) house = addStairs(copyOutsideWalls(house), point());
    for (let step = 0; step < (drawn ? 0 : 15); step += 1) {
      const floor = random() < 0.7 ? 0 : 1;
      const { walls, openings } = house.floors[floor];
      const wall = pick(walls), stairs = pick(house.stairs)?.id;
      house = pick([
        () => addWall(house, floor, point(), point()),
        () => addWall(house, floor, anywhere(), anywhere()),
        () => addRoom(house, floor, point(), point()),
        () => addOpening(house, floor, pick(['door', 'window']), wall?.id, random() * 15),
        () => flipDoor(house, floor, pick(openings)?.id),
        () => addStairs(house, point()),
        () => moveStairs(house, stairs, point()),
        () => rotateStairs(house, stairs),
        () => moveWall(house, floor, wall?.id, shift(), shift()),
        () => moveWallEnd(house, floor, wall?.a ?? point(), anywhere()),
        () => removePart(house, { kind: 'wall', id: wall?.id, floor }),
        () => copyOutsideWalls(house),
      ])();
    }
    const model = buildHouse(house, { show: pick(['1', '2', 'both']) });
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      assert.ok(object.matrixWorld.elements.every(Number.isFinite));
      if (object.geometry) assert.ok(object.geometry.attributes.position.array.every(Number.isFinite));
    });
    for (const { geometry } of raised(model)) assertFilled(geometry);
    if (meshes(model).length > 0) assert.ok(Number.isFinite(top(model)));
    disposeModel(model);
  }
  for (const { mock } of joins) {
    assert.ok(mock.callCount() > 0);
    // A join that fails must work on the second try.
    assert.deepEqual(mock.calls.filter((call, i) => call.error && mock.calls[i - 1]?.error), []);
    assert.equal(mock.calls.at(-1).error, undefined);
  }
});
