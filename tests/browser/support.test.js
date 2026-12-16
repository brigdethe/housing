import assert from 'node:assert/strict';
import { addFloor, addRoom, copyOutsideWalls } from '../../src/edits.js';
import { createHouse } from '../../src/house.js';
import { serializeHouse } from '../../src/storage.js';
import { appTest, button, colourAt, dragPlan, getHouse, getLift, menuItem, settle, toScreen } from './helpers.js';

const p = (x, z) => ({ x, z });
const ground = addRoom(createHouse(), 0, p(0, 0), p(24, 24));
const saved = (page) => page.evaluate(() => localStorage.getItem('house-builder:current'));
async function choose(page, name) {
  const target = button(page, name);
  if (!(await target.isVisible()) && await button(page, 'Expand tools').isVisible()) {
    await button(page, 'Expand tools').click();
  }
  await target.click({ timeout: 6000 });
}
const floor = async (page, n) => {
  await page.locator('.floors .menu-button').click();
  await menuItem(page, 'Floor ' + n).click();
};
async function redAt(page, point) {
  await settle(page);
  const [r, g] = await colourAt(page, await toScreen(page, point));
  assert.ok(r - g > 30, `expected red at ${JSON.stringify(point)}, got ${r},${g}`);
}

appTest('a floating third floor and partial overhang leave autosave and redo intact', { house: ground }, async (page) => {
  await choose(page, 'Add floor');
  await choose(page, 'Add floor');
  const before = await saved(page);
  await dragPlan(page, p(2, 12), p(20, 12));
  await redAt(page, p(10, 12));
  assert.equal(await saved(page), before);
  assert.match(await page.getByRole('status').textContent(), /Floor 3.*Floor 2/);
  await choose(page, 'Undo');
  await choose(page, 'Room');
  const blank = await saved(page);
  await dragPlan(page, p(18, 4), p(28, 18));
  await redAt(page, p(26, 11));
  assert.equal(await saved(page), blank);
  await choose(page, 'Redo');
  assert.equal(await saved(page), before);
});

appTest('moving and deleting support is refused until the upper room is removed', {
  house: copyOutsideWalls(addFloor(ground)),
}, async (page) => {
  const before = await getHouse(page);
  await choose(page, 'Select');
  await dragPlan(page, p(0, 12), p(4, 12));
  await redAt(page, p(2, 12));
  assert.deepEqual(await getHouse(page), before);
  const { x, y } = await toScreen(page, p(0, 12));
  await page.mouse.click(x, y);
  await page.keyboard.press('Delete');
  await redAt(page, p(12, 12));
  assert.deepEqual(await getHouse(page), before);
  assert.equal(await button(page, 'Undo').isEnabled(), false);
  await page.locator('.floors .menu-button').click();
  await menuItem(page, 'Remove top floor').click();
  await choose(page, 'Remove');
  await choose(page, 'Erase');
  await page.mouse.click(x, y);
  assert.equal((await getHouse(page)).floors[0].walls.length, 3);
});

const legacy = addRoom(addFloor(createHouse()), 1, p(0, 0), p(24, 24));
appTest('an unsupported autosave opens intact and can be repaired and undone', {
  house: null, reducedMotion: true,
  setup: (page) => page.addInitScript((value) => localStorage.setItem('house-builder:current', value), serializeHouse(legacy)),
}, async (page) => {
  await button(page, '3D').waitFor();
  assert.match(await page.getByRole('status').textContent(), /Floor 2.*3D/);
  await choose(page, '3D');
  assert.equal(await getLift(page), 0);
  await redAt(page, p(12, 12));
  await dragPlan(page, p(4, 5), p(10, 5));
  assert.equal(await saved(page), serializeHouse(legacy));
  await floor(page, 1);
  await choose(page, 'Room');
  await dragPlan(page, p(0, 0), p(24, 24));
  await choose(page, '3D');
  assert.equal(await getLift(page), 1);
  await choose(page, 'Undo');
  assert.equal(await getLift(page), 0);
  assert.deepEqual(await getHouse(page), legacy);
});
