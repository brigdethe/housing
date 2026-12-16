import assert from 'node:assert/strict';
import { createHouse, wallLength } from '../../src/house.js';
import { addRoom } from '../../src/edits.js';
import { spaces } from '../../src/spaces.js';
import { appTest, button, dragPlan, getHouse, toScreen, touchInput } from './helpers.js';

const p = (x, z) => ({ x, z });
const empty = createHouse();
const shared = addRoom(addRoom(empty, 0, p(-8, -6), p(2, 6)), 0, p(2, -6), p(8, 6));
const rooms = async (page) => spaces((await getHouse(page)).floors[0]);

appTest('typed dimensions and room names, keyboard isolation and undo', { house: empty }, async (page) => {
  await button(page, 'Room').click();
  assert.equal(await button(page, 'Exact size').count(), 0);
  await dragPlan(page, p(-6, -5), p(4, 3));
  await button(page, 'Expand tools').click();
  await button(page, 'Select').click();
  const { x, y } = await toScreen(page, p(0, 0));
  await page.mouse.click(x, y);
  const edit = page.getByRole('button', { name: /Edit room/ });
  await edit.click();
  await page.getByLabel('Width (ft)').fill('10.125');
  await page.getByLabel('Depth (ft)').fill('8.25');
  await page.keyboard.press('Enter');
  assert.equal((await rooms(page))[0].area, 10.125 * 8.25);
  await edit.click();
  await page.getByLabel('Room name').fill('<Den>');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  assert.equal((await rooms(page))[0].name, '');
  await edit.click();
  await page.getByLabel('Room name').fill('<Den>');
  await page.getByLabel('Depth (ft)').fill('9.125');
  await button(page, 'Apply').click();
  assert.equal((await rooms(page))[0].area, 10.125 * 9.125);
  assert.match(await page.locator('.room-label').innerText(), /<Den>/);
  await button(page, 'Undo').click();
  assert.equal((await rooms(page))[0].name, '');
});

appTest('exact wall direction and invalid edit', { house: empty }, async (page) => {
  assert.equal(await button(page, 'Exact size').count(), 0);
  await dragPlan(page, p(0, 0), p(-3, 4));
  await button(page, 'Expand tools').click();
  await button(page, 'Select').click();
  const { x, y } = await toScreen(page, p(-1.5, 2));
  await page.mouse.click(x, y);
  const edit = page.getByRole('button', { name: /Edit length/ });
  await edit.click();
  await page.getByLabel('Length (ft)').fill('6.25');
  await button(page, 'Apply').click();
  const house = await getHouse(page);
  assert.equal(wallLength(house.floors[0].walls[0]), 6.25);
  await edit.click();
  await page.getByLabel('Length (ft)').fill('-1');
  await page.keyboard.press('Enter');
  assert.deepEqual(await getHouse(page), house);
  await page.getByLabel('Length (ft)').fill('8.125');
  await page.keyboard.press('Enter');
  assert.equal(wallLength((await getHouse(page)).floors[0].walls[0]), 8.125);
});

appTest('touch room drag adjusts shared walls in one step and rejects collapse', {
  house: shared, touch: true, viewport: { width: 375, height: 812 },
}, async (page) => {
  await button(page, 'Select').tap();
  const touch = await touchInput(page);
  async function move(dx) {
    const start = await toScreen(page, p(-3, 0));
    const end = await toScreen(page, p(-3 + dx, 0));
    await touch('touchStart', [start.x, start.y]);
    await touch('touchMove', [end.x, end.y]);
    await touch('touchEnd');
  }
  await move(2);
  assert.deepEqual((await rooms(page)).map((r) => r.area), [120, 48]);
  await button(page, 'Undo').tap();
  assert.deepEqual(await getHouse(page), shared);
  await move(6);
  assert.deepEqual(await getHouse(page), shared);
  assert.equal(await button(page, 'Redo').isEnabled(), true);
});
