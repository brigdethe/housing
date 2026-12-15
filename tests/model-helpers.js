import { addFloor } from '../src/edits.js';
import assert from 'node:assert/strict';
import { Box3, Raycaster, Triangle, Vector3 } from 'three';
import { createHouse } from '../src/house.js';
import {
  addOpening, addRoom, addStairs, addWall, copyOutsideWalls, flipDoor, moveStairs, moveWall, moveWallEnd, removePart, rotateStairs,
} from '../src/edits.js';
import { exampleHouse } from '../src/example.js';

export const p = (x, z) => ({ x, z });
export const close = (actual, expected, gap = 1e-4) => assert.ok(Math.abs(actual - expected) <= gap, `${actual} is not ${expected}`);

export const top = (object) => new Box3().setFromObject(object).max.y;
export const bottom = (object) => new Box3().setFromObject(object).min.y;

// The first surface a ray meets, as a Three.js intersection, or undefined. Lines are ignored.
export function firstHit(model, origin, direction) {
  model.updateMatrixWorld(true);
  const ray = new Raycaster(new Vector3(...origin), new Vector3(...direction).normalize());
  return ray.intersectObject(model, true).find((hit) => hit.object.isMesh);
}

export function named(model, name) {
  const found = [];
  model.traverse((object) => {
    if (object.name === name) found.push(object);
  });
  return found;
}

// Whether the object, or a group it belongs to, has this name.
export function isPartOf(object, name) {
  for (let part = object; part; part = part.parent) if (part.name === name) return true;
  return false;
}

export const meshes = (model) => {
  const found = [];
  model.traverse((object) => object.isMesh && found.push(object));
  return found;
};

// Every line segment of an object's own lines, as [start, end] in world space.
export function segments(object) {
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

// The area of a raised plan three ways: its top, its bottom, and the area its sides
// enclose, which doesn't depend on how the top and bottom were filled in.
export function planAreas(geometry) {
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
export function assertFilled(geometry) {
  const { top: above, bottom: below, enclosed } = planAreas(geometry);
  assert.ok(enclosed > 0);
  close(above, enclosed, 0.02);
  close(below, enclosed, 0.02);
}

// The same messy houses every time, with a random choice function for the caller.
export function* randomHouses(count) {
  let seed = 23;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const point = () => p(Math.round(random() * 60) / 2, Math.round(random() * 60) / 2);
  const anywhere = () => p(random() * 30, random() * 30);
  const shift = () => Math.round(random() * 24 - 12) / 2;
  for (let run = 0; run < count; run += 1) {
    let house = run % 4 ? addFloor(createHouse()) : exampleHouse();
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
    yield { house, pick };
  }
}
