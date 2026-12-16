import assert from 'node:assert/strict';
import { addFloor, addRoom, addStairs, addWall, copyOutsideWalls, setRoof } from '../../src/edits.js';
import { createHouse, stairFootprint } from '../../src/house.js';
import { toRings } from '../../src/model/shapes.js';
import { appTest, button, dragPlan, getHouse, getLift, toScreen } from './helpers.js';

const p = (x, z) => ({ x, z });
const base = addRoom(createHouse(), 0, p(0, 0), p(24, 24));
const stairs = addStairs(base, p(12, 12));
const choose = (page, name) => button(page, name).click();
const saved = (page) => page.evaluate(() => localStorage.getItem('house-builder:current'));
async function click(page, point) {
  const { x, y } = await toScreen(page, point);
  await page.mouse.click(x, y);
}
async function marked(page, reason) {
  assert.match(await page.getByRole('status').textContent(), reason);
  assert.ok(await page.locator('.unsupported path').getAttribute('d'));
}

appTest('an upper wall can be sketched but the lift slider waits for a slab', {
  house: addFloor(base), reducedMotion: true,
}, async (page) => {
  await page.evaluate(() => window.houseBuilder.setFloor(1));
  await dragPlan(page, p(6, 12), p(18, 12));
  assert.equal((await getHouse(page)).floors[1].walls.length, 1);
  await page.getByRole('slider').press('End');
  assert.equal(await getLift(page), 0);
  await marked(page, /Floor 2.*Close/);
  await choose(page, 'Room');
  await dragPlan(page, p(3, 3), p(21, 21));
  await choose(page, '3D');
  assert.equal(await getLift(page), 1);
});

appTest('touch refuses duplicate and overlapping stairs, then guides landing repair with the roof retained', {
  house: setRoof(stairs, 'gable'), touch: true, reducedMotion: true,
}, async (page) => {
  await button(page, 'Stairs').tap();
  const before = await saved(page);
  for (const at of [12, 13]) {
    const { x, y } = await toScreen(page, p(at, 12));
    await page.touchscreen.tap(x, y);
    await marked(page, /overlap/);
    assert.equal(await saved(page), before);
    assert.equal(await button(page, 'Undo').isEnabled(), false);
  }
  await button(page, '3D').tap();
  assert.equal(await getLift(page), 0);
  await marked(page, /landing on Floor 2/);
  await button(page, 'Copy outside walls').tap();
  await button(page, '3D').tap();
  assert.equal(await getLift(page), 1);
  assert.equal((await getHouse(page)).roof, 'gable');
  await choose(page, 'Undo');
  assert.equal(await getLift(page), 0);
});

appTest('dragging stairs onto an identical flight marks the destination and keeps the saved house', {
  house: addStairs(stairs, p(18, 12)), reducedMotion: true,
}, async (page) => {
  const before = await saved(page);
  const house = await getHouse(page);
  await choose(page, 'Select');
  await dragPlan(page, p(12, 12), p(18, 12));
  await marked(page, /overlap/);
  const [ring] = toRings(stairFootprint(house.stairs[1]));
  assert.equal(await page.locator('.unsupported path').getAttribute('d'), `M${ring.join('L')}Z`);
  assert.deepEqual(await getHouse(page), house);
  assert.equal(await saved(page), before);
  assert.equal(await button(page, 'Undo').isEnabled(), false);
});

appTest('a wall through an upstairs stairwell leaves redo and autosave intact', {
  house: copyOutsideWalls(stairs),
}, async (page) => {
  await page.evaluate(() => window.houseBuilder.setFloor(1));
  await dragPlan(page, p(4, 3), p(4, 20));
  const valid = await getHouse(page);
  await choose(page, 'Undo');
  const before = await saved(page);
  await dragPlan(page, p(0, 12), p(24, 12));
  await marked(page, /stairs on Floor 2/);
  assert.equal(await saved(page), before);
  await choose(page, 'Redo');
  assert.deepEqual(await getHouse(page), valid);
});

appTest('door placement picks the clear swing and keyboard Flip cannot undo the clearance', {
  house: addWall(base, 0, p(6, 2), p(18, 2)),
}, async (page) => {
  await choose(page, 'Door');
  await click(page, p(12, 0));
  const house = await getHouse(page);
  assert.equal(house.floors[0].openings[0].flip, true);
  assert.match(await page.getByRole('status').textContent(), /flipped/);
  await choose(page, 'Select');
  await click(page, p(12, 0));
  await button(page, 'Flip').press('Enter');
  await marked(page, /swing blocked/);
  assert.deepEqual(await getHouse(page), house);
  await choose(page, 'Undo');
  assert.equal((await getHouse(page)).floors[0].openings.length, 0);
});
