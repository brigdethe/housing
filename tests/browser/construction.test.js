import assert from 'node:assert/strict';
import { createHouse } from '../../src/house.js';
import { addRoom, addStairs, copyOutsideWalls } from '../../src/edits.js';
import { appTest, button, getHouse, menuItem, setLift, toScreen } from './helpers.js';

const p = (x, z) => ({ x, z });
const house = copyOutsideWalls(addStairs(addRoom(createHouse(), 0, p(-13, -13), p(13, 13)), p(0, 0)));
const choose = async (page, name) => {
  await page.locator('.floors .menu-button').click();
  await menuItem(page, name).click();
};

appTest('floor sizes validate, undo, persist, isolate and reset', { house }, async (page) => {
  await choose(page, 'Floor settings');
  const height = page.getByLabel(/Ceiling height/);
  await height.fill('23');
  await page.keyboard.press('Enter');
  assert.match(await page.locator('.sizes [role=alert]').innerText(), /between/);
  assert.deepEqual(await getHouse(page), house);
  await height.fill('12');
  await page.getByLabel(/Wall thickness/).fill('0.9');
  await page.keyboard.press('Enter');
  const changed = await getHouse(page);
  assert.equal(changed.floors[0].wallHeight, 12);
  assert.equal(changed.floors[0].wallThickness, 0.9);
  assert.deepEqual(changed.floors[1], house.floors[1]);
  await button(page, 'Undo').click();
  assert.deepEqual(await getHouse(page), house);
  await button(page, 'Redo').click();
  await page.reload();
  await page.locator('canvas').waitFor();
  assert.deepEqual(await getHouse(page), changed);
  await setLift(page, 0.5);
  await setLift(page, 1);
  await choose(page, 'Floor 2');
  await setLift(page, 0);
  await page.getByLabel('House drawing, Floor 2').waitFor();
  await choose(page, 'Floor 1');
  await choose(page, 'Floor settings');
  await button(page, 'Restore defaults').click();
  await button(page, 'Apply').click();
  assert.deepEqual(await getHouse(page), house);
});

appTest('phone shows stair dimensions and headroom', {
  house, touch: true, viewport: { width: 375, height: 812 },
}, async (page) => {
  await button(page, 'Select').tap();
  const { x, y } = await toScreen(page, p(0, 0));
  await page.touchscreen.tap(x, y);
  await page.getByRole('button', { name: /Stair details/ }).tap();
  const text = await page.getByRole('dialog').innerText();
  for (const label of ['16 steps', '10 ft', '12.5 ft', '7.5 in', '9.38 in', 'Unobstructed']) assert.ok(text.includes(label), text);
  await button(page, 'Close').tap();
});

appTest('New resets a custom blank floor and Undo restores it', { house: createHouse() }, async (page) => {
  await choose(page, 'Floor settings');
  await page.getByLabel(/Ceiling height/).fill('15');
  await button(page, 'Apply').click();
  await button(page, 'File').click();
  await menuItem(page, 'New').click();
  assert.deepEqual(await getHouse(page), createHouse());
  await button(page, 'Undo').click();
  assert.equal((await getHouse(page)).floors[0].wallHeight, 15);
});
