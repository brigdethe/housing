import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Mesh } from 'three';
import { FINISHES, PARTS, setMaterial } from '../src/materials.js';
import { projectSurface } from '../src/model/finishes.js';
import { exampleHouse } from '../src/example.js';
import { HouseFileError, parseHouse, serializeHouse } from '../src/storage.js';

const house = exampleHouse();
const brick = { finish: 'brick', color: '#b15842' };

test('finishes round-trip independently and return to exactly the legacy file', () => {
  let design = house;
  for (const part of PARTS) {
    for (const [finish, color] of Object.entries(FINISHES)) {
      const next = setMaterial(design, part, { finish, color });
      assert.equal(next.floors, house.floors);
      assert.equal(setMaterial(next, part, { finish, color }), next);
      assert.deepEqual(parseHouse(serializeHouse(next)), next);
      design = next;
    }
  }
  assert.equal(serializeHouse(setMaterial(design)), serializeHouse(house));
  for (const part of PARTS) design = setMaterial(design, part);
  assert.deepEqual(design, house);
});

test('rejects invalid materials from a file and ignores invalid edit requests', () => {
  for (const materials of [false, [], null, { floor: brick }, { roof: null }, { wall: {} },
    { trim: { ...brick, finish: 'constructor' } }, { wall: { ...brick, color: '#ffffff00' } }]) {
    assert.throws(() => parseHouse(serializeHouse({ ...house, materials })), HouseFileError);
  }
  assert.equal(setMaterial(house, '__proto__', brick), house);
  assert.equal(setMaterial(house, 'roof', { ...brick, color: 100 }), house);
});

test('wall texture lines stay continuous across translated openings, with one projection per geometry', () => {
  const left = new Mesh(new BoxGeometry(1, 1, 1));
  const right = new Mesh(new BoxGeometry(1, 1, 1));
  right.position.x = 1;
  projectSurface(left);
  projectSurface(right);
  const uv = left.geometry.attributes.uv;
  assert.equal(uv.getX(17), right.geometry.attributes.uv.getX(16));
  assert.equal(uv.getY(17), right.geometry.attributes.uv.getY(16));
  projectSurface(left);
  assert.equal(left.geometry.attributes.uv, uv);
});
