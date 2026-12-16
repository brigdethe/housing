import assert from 'node:assert/strict';
import { appTest, button, commit, differentPixels, drag, getHouse, setLift, settle, touchInput } from './helpers.js';
import { exampleHouse } from '../../src/example.js';
import { addFloor, addRoom, addStairs, duplicateFloor, setRoof } from '../../src/edits.js';
import { createHouse } from '../../src/house.js';

const walk = (page) => page.evaluate(() => window.houseBuilder.view.walk);
async function enter(page) {
  await button(page, 'View').click();
  await button(page, 'Walk').click();
  await settle(page);
}
const house = setRoof(duplicateFloor(exampleHouse(), 1), 'gable');

appTest('walk preserves an exploded cutaway, stops on blur and exits on Escape, undo or Flat', {
  house, reducedMotion: true,
}, async (page) => {
  await setLift(page, 1);
  await button(page, 'Close message').click();
  await button(page, 'View').click();
  await page.getByLabel('Cutaway').check();
  await page.getByLabel('Explode').check();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.houseBuilder.view.turnBy(90, 10));
  await settle(page);
  const before = await page.screenshot();
  await enter(page);
  assert.ok(await page.evaluate(() => window.houseBuilder.shownParts.includes('Roof')));
  const first = await walk(page);
  await page.keyboard.down('w');
  await page.waitForFunction((z) => window.houseBuilder.view.walk.z > z + 0.7, first.z);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const stopped = await walk(page);
  await settle(page);
  assert.deepEqual(await walk(page), stopped);
  await page.keyboard.up('w');
  await drag(page, { x: 400, y: 300 }, { x: 560, y: 380 });
  assert.ok((await walk(page)).yaw > first.yaw + 0.8);
  await page.keyboard.press('Escape');
  await settle(page);
  assert.equal(await walk(page), null);
  assert.equal(await differentPixels(page, before, await page.screenshot()), 0);
  assert.deepEqual(await getHouse(page), house);
  await commit(page, setRoof(house, 'flat'));
  await enter(page);
  await page.keyboard.press('Control+z');
  assert.equal(await walk(page), null);
  assert.deepEqual(await getHouse(page), house);
  await enter(page);
  await setLift(page, 0);
  assert.equal(await walk(page), null);
});

const large = { width: 1376, height: 900 };
const small = { width: 1152, height: 492 };
let tower = house;
for (let floor = 2; floor < 8; floor++) tower = duplicateFloor(addFloor(tower), floor);

appTest('resizing during Walk restores the same exploded orbit as resizing outside Walk', {
  house: tower, viewport: large, reducedMotion: true,
}, async (page) => {
  await setLift(page, 1);
  await button(page, 'Close message').click();
  await button(page, 'View').click();
  await page.getByLabel('Explode').check();
  await page.getByLabel('Floor separation').press('End');
  await page.keyboard.press('Escape');
  const resize = async (size) => {
    await page.setViewportSize(size);
    await settle(page);
  };
  await resize(small);
  const fitted = await page.screenshot();
  await resize(large);
  await enter(page);
  await resize(small);
  await page.keyboard.press('Escape');
  await settle(page);
  assert.equal(await differentPixels(page, fitted, await page.screenshot()), 0);
});

appTest('Walk offers the pad on touch laptops with a primary mouse', {
  house, reducedMotion: true,
  setup: (page) => page.addInitScript(() => Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 })),
}, async (page) => {
  await setLift(page, 1);
  await enter(page);
  assert.match(await page.locator('.walk-hint').innerText(), /Use pad/);
  assert.ok(await page.locator('.walk-stick').isVisible());
});

const stairs = duplicateFloor(addStairs(addRoom(createHouse(), 0, { x: -14, z: -14 }, { x: 14, z: 14 }), { x: 0, z: 0 }), 1);
appTest('touch move and look together, cancel and resize, then keyboard climb and descend', {
  house: stairs, viewport: { width: 375, height: 812 }, touch: true, reducedMotion: true,
}, async (page) => {
  await setLift(page, 1);
  await button(page, 'Close message').tap();
  await button(page, 'View').tap();
  await button(page, 'Walk').tap();
  const first = await walk(page);
  const touch = await touchInput(page);
  const { x, y } = await page.locator('.walk-stick').boundingBox();
  const pad = [x + 52, y + 16, 1];
  await touch('touchStart', pad);
  await touch('touchStart', pad, [240, 380, 2]);
  await touch('touchMove', pad, [260, 320, 2]);
  await page.waitForFunction((z) => window.houseBuilder.view.walk.z < z - 0.3, first.z);
  await touch('touchCancel');
  const stopped = await walk(page);
  assert.ok(stopped.pitch > first.pitch);
  await page.setViewportSize({ width: 812, height: 375 });
  await settle(page);
  assert.deepEqual(await walk(page), stopped);
  await touch('touchStart', [310, 190]);
  await touch('touchMove', [395, 165]);
  await touch('touchEnd');
  await button(page, 'Exit walk').tap();
  assert.equal(await walk(page), null);
  await enter(page);
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => window.houseBuilder.view.walk.floor === 1);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.down('s');
  await page.waitForFunction(() => window.houseBuilder.view.walk.y === 0);
  await page.keyboard.up('s');
  await page.evaluate((data) => window.houseBuilder.load(data), house);
  assert.equal(await walk(page), null);
});

appTest('empty floor offers help instead of an unusable walk', { house: createHouse() }, async (page) => {
  await setLift(page, 1);
  await enter(page);
  assert.equal(await walk(page), null);
  await page.getByText(/No clear starting spot/).waitFor();
});
