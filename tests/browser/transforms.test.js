import assert from 'node:assert/strict';
import { createHouse } from '../../src/house.js';
import { addOpening, addRoom, addColumn, addFloor, addWall } from '../../src/edits.js';
import { appTest, getHouse, toScreen, dragPlan, button } from './helpers.js';

const p = (x, z) => ({ x, z });
const box = addRoom(createHouse(), 0, p(-12, -8), p(12, 8));
const house = addFloor(addColumn(addColumn(addOpening(box, 0, 'door', 'w1', 5), 0, p(-4, 0)), 0, p(4, 0)));
const pick = async (page, point, touch = false) => {
  const { x, y } = await toScreen(page, point);
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
};
const selection = (page) => page.evaluate(() => window.houseBuilder.selection);

appTest('Shift forms a movable group. Paste is cancellable, repeatable and undoable across floors', { house }, async (page) => {
  page.setDefaultTimeout(5000);
  await button(page, 'Select').click();
  await pick(page, p(-4, 0));
  await page.keyboard.down('Shift');
  await pick(page, p(4, 0));
  await page.keyboard.up('Shift');
  assert.equal((await selection(page)).parts.length, 2);
  await dragPlan(page, p(-4, 0), p(-4, -4));
  const moved = await getHouse(page);
  assert.deepEqual(moved.floors[0].columns.map((c) => c.z), [-4, -4]);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Escape');
  assert.equal(await selection(page), null);
  assert.deepEqual(await getHouse(page), moved);
  for (const z of [0, 4]) {
    await page.keyboard.press('Control+v');
    await pick(page, p(0, z));
  }
  assert.equal((await getHouse(page)).floors[0].columns.length, 6);
  await page.keyboard.press('Delete');
  assert.equal((await getHouse(page)).floors[0].columns.length, 4);
  await page.keyboard.press('Control+z');
  assert.equal((await getHouse(page)).floors[0].columns.length, 6);
  await page.evaluate(() => window.houseBuilder.setFloor(1));
  assert.equal(await selection(page), null);
  await button(page, 'Paste').click();
  await pick(page, p(0, -4));
  assert.equal((await getHouse(page)).floors[1].columns.length, 2);
});

appTest('touch selection toggles and transforms. A refused paste keeps history intact', {
  house, viewport: { width: 812, height: 375 }, touch: true,
}, async (page) => {
  page.setDefaultTimeout(5000);
  await button(page, 'Select').tap();
  await button(page, 'Multi').tap();
  await pick(page, p(-4, 0), true);
  await pick(page, p(4, 0), true);
  assert.equal((await selection(page)).kind, 'group');
  await pick(page, p(4, 0), true);
  assert.equal((await selection(page)).kind, 'column');
  await pick(page, p(4, 0), true);
  await button(page, 'Rotate').tap();
  assert.deepEqual((await getHouse(page)).floors[0].columns.map((c) => c.z), [-4, 4]);
  await button(page, 'Copy').tap();
  await button(page, 'Paste').tap();
  await pick(page, p(0, 0), true);
  assert.equal((await getHouse(page)).floors[0].columns.length, 2);
  await button(page, 'Undo').tap();
  assert.deepEqual(await getHouse(page), house);
});

appTest('a standalone door pastes on another wall and its mirror survives undo', { house }, async (page) => {
  page.setDefaultTimeout(5000);
  await button(page, 'Select').click();
  await pick(page, p(-7, -8));
  await button(page, 'Mirror').click();
  await button(page, 'Copy').click();
  await button(page, 'Paste').click();
  await pick(page, p(12, 0));
  const doors = (await getHouse(page)).floors[0].openings;
  assert.equal(doors.length, 2);
  assert.equal(doors[1].wallId, 'w2');
  assert.equal(doors[1].mirrored, true);
  await button(page, 'Undo').click();
  assert.equal((await getHouse(page)).floors[0].openings[0].mirrored, true);
});

appTest('deleting a surrounded room explains the refusal and keeps history intact', { house }, async (page) => {
  let grid = createHouse();
  for (let i = 0; i <= 30; i += 10) {
    grid = addWall(grid, 0, p(i, 0), p(i, 30));
    grid = addWall(grid, 0, p(0, i), p(30, i));
  }
  grid = addColumn(addColumn(grid, 0, p(15, 15)), 0, p(5, 5));
  await page.evaluate((data) => window.houseBuilder.load(data), grid);
  await button(page, 'Select').click();
  await pick(page, p(12, 12));
  assert.equal((await selection(page)).kind, 'room');
  for (const mixed of [false, true]) {
    if (mixed) {
      await page.keyboard.down('Shift');
      await pick(page, p(5, 5));
      await page.keyboard.up('Shift');
      assert.equal((await selection(page)).kind, 'group');
    }
    await page.keyboard.press('Delete');
    assert.deepEqual(await getHouse(page), grid);
    assert.equal(await button(page, 'Undo').isEnabled(), false);
    assert.equal(await page.getByText(/Nothing deleted. Shared walls/).isVisible(), true);
    await button(page, 'Close message').click();
  }
});
