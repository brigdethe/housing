import assert from 'node:assert/strict';
import { createHouse } from '../../src/house.js';
import { addRoom } from '../../src/edits.js';
import { appTest, button, dragPlan, getHouse, menuItem, toScreen, waitForLift } from './helpers.js';

const p = (x, z) => ({ x, z });
const ground = addRoom(createHouse(), 0, p(0, 0), p(12, 10));
const choose = (page, label) => button(page, label).click();
const click = async (page, point) => {
  const { x, y } = await toScreen(page, point);
  await page.mouse.click(x, y);
};
const upstairs = async (page) => {
  await choose(page, '+ Add floor');
  await choose(page, 'Copy outside walls');
};
const store = (page) => page.evaluate(() => localStorage.getItem('house-builder:current'));
const blocked = async (page, action) => {
  const before = await store(page);
  await action();
  assert.equal(await store(page), before);
  assert.ok(await page.locator('.unsupported path').getAttribute('d'));
};

appTest('a balcony needs its bearing span, stays open and moves as one undo step', {
  house: ground, reducedMotion: true,
}, async (page) => {
  await choose(page, 'Zoom out');
  await choose(page, 'Zoom out');
  await choose(page, 'Select');
  await click(page, p(6, 10));
  await choose(page, 'Load-bearing');
  assert.equal(await button(page, 'Load-bearing').getAttribute('aria-pressed'), 'true');
  await upstairs(page);
  await choose(page, 'Balcony');
  await blocked(page, () => dragPlan(page, p(2, 10), p(8, 14)));
  await dragPlan(page, p(2, 10), p(8, 13));
  const house = await getHouse(page);
  assert.equal(house.floors[1].walls.length, 4);
  assert.equal(house.floors[1].balconies[0].b.z, 13);
  await choose(page, 'Select');
  await blocked(page, () => dragPlan(page, p(5, 11.5), p(5, 13)));
  await dragPlan(page, p(5, 11.5), p(7, 11.5));
  assert.equal((await getHouse(page)).floors[1].balconies[0].a.x, 4);
  await choose(page, 'Undo');
  assert.deepEqual(await getHouse(page), house);
  await choose(page, 'Redo');
  await click(page, p(7, 11.5));
  await choose(page, 'Delete');
  assert.equal((await getHouse(page)).floors[1].balconies, undefined);
  await choose(page, 'Undo');
  await choose(page, '3D');
  await waitForLift(page, 1);
  await choose(page, 'Flat');
  await waitForLift(page, 0);
  await choose(page, 'Floor 2');
  await menuItem(page, 'Floor 1').click();
  await click(page, p(6, 10));
  await blocked(page, () => choose(page, 'Load-bearing'));
  assert.equal((await getHouse(page)).floors[0].walls.filter((w) => w.bearing).length, 1);
});

appTest('a wall overlapping the balcony rail is blocked in either order without a history step', {
  house: ground,
}, async (page) => {
  await choose(page, 'Zoom out');
  await choose(page, 'Zoom out');
  await choose(page, 'Select');
  await click(page, p(6, 10));
  await choose(page, 'Load-bearing');
  await upstairs(page);
  const empty = await getHouse(page);
  const wall = () => dragPlan(page, p(2, 13), p(8, 13));
  const deck = () => dragPlan(page, p(2, 10), p(8, 13));
  for (const [first, draw, second, reject] of [['Balcony', deck, 'Wall', wall], ['Wall', wall, 'Balcony', deck]]) {
    await choose(page, first);
    await draw();
    const before = await getHouse(page);
    assert.notDeepEqual(before, empty);
    await choose(page, second);
    await blocked(page, reject);
    assert.match(await page.getByRole('status').textContent(), /Keep the balcony clear/);
    assert.deepEqual(await getHouse(page), before);
    await choose(page, 'Undo');
    assert.deepEqual(await getHouse(page), empty);
    await choose(page, 'Redo');
    assert.deepEqual(await getHouse(page), before);
    await choose(page, 'Undo');
  }
});

appTest('column placement, collision, moves, removal and protection under a projection', {
  house: ground,
}, async (page) => {
  await choose(page, 'Zoom out');
  await choose(page, 'Zoom out');
  await choose(page, 'Zoom out');
  await choose(page, 'Column');
  await blocked(page, () => click(page, p(6, 10)));
  await click(page, p(6, 14));
  assert.equal((await getHouse(page)).floors[0].columns[0].x, 6);
  await blocked(page, () => click(page, p(6, 14)));
  await choose(page, 'Select');
  await dragPlan(page, p(6, 14), p(4, 14));
  assert.equal((await getHouse(page)).floors[0].columns[0].x, 4);
  await page.keyboard.press('Delete');
  assert.equal((await getHouse(page)).floors[0].columns, undefined);
  await choose(page, 'Undo');
  await upstairs(page);
  await choose(page, 'Room');
  await dragPlan(page, p(2, 10), p(6, 14));
  assert.ok((await getHouse(page)).floors[1].walls.length > 4);
  await choose(page, 'Floor 2');
  await menuItem(page, 'Floor 1').click();
  await choose(page, 'Select');
  await click(page, p(4, 14));
  await blocked(page, () => page.keyboard.press('Delete'));
  await blocked(page, () => dragPlan(page, p(4, 14), p(6, 14)));
});
