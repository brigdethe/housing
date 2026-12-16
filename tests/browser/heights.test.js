import assert from 'node:assert/strict';
import { addFloor, addOpening, addRoom, addWall, copyOutsideWalls, setRoof } from '../../src/edits.js';
import { wallHeights } from '../../src/heights.js';
import { createHouse } from '../../src/house.js';
import { appTest, button, drag, getHouse, getLift, settle, touchInput } from './helpers.js';

const p = (x, z) => ({ x, z });
const single = addRoom(createHouse(), 0, p(0, 0), p(24, 16));
const divided = addWall(single, 0, p(10, 0), p(10, 16));
const options = { house: divided, reducedMotion: true };
const handle = (page) => page.locator('.pull-handle');
const heights = async (page, floor = 0) => [...wallHeights(await getHouse(page))[floor].values()];
const saved = (page) => page.evaluate(() => localStorage.getItem('house-builder:current'));
const at = (page, x, y, z, floor = 0) => page.evaluate(([point, level]) => {
  const { view } = window.houseBuilder;
  const { left, top } = view.canvas.getBoundingClientRect();
  const { x, y } = view.toScreen(point, level);
  return { x: x + left, y: y + top };
}, [{ x, y, z }, floor]);
async function tap3D(page, ...point) {
  const { x, y } = await at(page, ...point);
  await page.mouse.click(x, y);
  await settle(page);
}
async function open3D(page) {
  await button(page, '3D').click();
  assert.equal(await getLift(page), 1);
  await settle(page);
}
async function middle(locator) {
  const { x, y, width, height } = await locator.boundingBox();
  return { x: x + width / 2, y: y + height / 2 };
}
const perFoot = (page) => page.evaluate(() => 1 / window.houseBuilder.view.feetPerPixelUp);
async function pull(page, feet) {
  const from = await middle(handle(page));
  await drag(page, from, { x: from.x, y: from.y - feet * await perFoot(page) }, { steps: 12 });
  await settle(page);
}

appTest('a wall is tapped and pulled down in 3D as one step, and the view keeps still', options, async (page) => {
  await open3D(page);
  assert.equal(await handle(page).isVisible(), false);
  await tap3D(page, 17, 5, 16.25);
  assert.equal(await handle(page).innerText(), '9 ft');
  const still = await at(page, 0, 0, 0);
  const before = await saved(page);
  const from = await middle(handle(page));
  const scale = await perFoot(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 5 * scale, { steps: 6 });
  await settle(page);
  assert.equal(await handle(page).innerText(), '4 ft');
  assert.equal(await saved(page), before, 'nothing is saved while pulling');
  // The handle stays under the pointer.
  assert.ok(Math.abs((await middle(handle(page))).y - (from.y + 5 * scale)) < 3);
  await page.mouse.up();
  await settle(page);
  assert.deepEqual((await heights(page)).filter((height) => height !== 9), [4]);
  const after = await at(page, 0, 0, 0);
  assert.ok(Math.hypot(after.x - still.x, after.y - still.y) < 0.01);
  await page.waitForFunction((old) => localStorage.getItem('house-builder:current') !== old, before);
  await button(page, 'Undo').click();
  assert.ok((await heights(page)).every((height) => height === 9));
  assert.equal(await handle(page).isVisible(), true, 'the wall stays picked');
  assert.equal(await handle(page).innerText(), '9 ft');
  await button(page, 'Redo').click();
  assert.equal(await handle(page).innerText(), '4 ft');
});

appTest('turning the house still works, and Escape puts a pulled wall back', options, async (page) => {
  await open3D(page);
  await tap3D(page, 17, 5, 16.25);
  const house = await getHouse(page);
  const from = await middle(handle(page));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 60, { steps: 4 });
  await page.keyboard.press('Control+z');
  await settle(page);
  assert.deepEqual(await getHouse(page), house, 'undo only stops the pull');
  assert.equal(await handle(page).innerText(), '9 ft');
  await page.mouse.up();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 60, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await settle(page);
  assert.deepEqual(await getHouse(page), house);
  assert.equal(await handle(page).innerText(), '9 ft');
  await drag(page, { x: 200, y: 400 }, { x: 320, y: 400 });
  await settle(page);
  assert.equal(await handle(page).isVisible(), true);
  assert.notEqual((await middle(handle(page))).x, from.x);
  await page.keyboard.press('Escape');
  assert.equal(await handle(page).isVisible(), false);
  await page.mouse.click(60, 400);
  assert.equal(await handle(page).isVisible(), false);
});

appTest('the choices, the number and the arrow keys set a height', options, async (page) => {
  await open3D(page);
  await tap3D(page, 17, 5, 16.25);
  const now = async () => (await heights(page)).find((height) => height !== 9) ?? 9;
  await button(page, 'Low').click();
  assert.equal(await now(), 3.5);
  await button(page, 'Half').click();
  assert.equal(await now(), 4.5);
  const number = page.getByRole('spinbutton', { name: 'Height in feet' });
  await number.fill('12');
  await number.press('Enter');
  assert.equal(await now(), 12);
  await handle(page).press('ArrowDown');
  assert.equal(await now(), 11.5);
  await handle(page).press('Home');
  assert.equal(await now(), 1);
  await handle(page).press('ArrowDown');
  assert.match(await page.locator('.pull-reason').textContent(), /lowest/);
  await number.fill('');
  await number.press('Enter');
  assert.equal(await number.inputValue(), '1');
  await button(page, 'Full').click();
  assert.equal(await now(), 9);
  assert.ok((await getHouse(page)).floors[0].walls.every((wall) => !('height' in wall)));
});

appTest('tapping a floor changes the whole room', options, async (page) => {
  await page.evaluate(() => window.houseBuilder.view.setLift(1));
  // From high up the floor shows between the walls.
  await page.evaluate(() => window.houseBuilder.view.turnBy(0, 200));
  await settle(page);
  await tap3D(page, 17, 0.02, 8);
  assert.equal(await page.locator('.pull-title:visible').textContent(), 'Room walls');
  await button(page, 'Low').click();
  assert.equal((await heights(page)).filter((height) => height === 3.5).length, 4);
  assert.equal((await heights(page)).filter((height) => height === 9).length, 3);
});

appTest('a wall that holds up a floor or has a door says why it stops', {
  house: addOpening(copyOutsideWalls(addFloor(divided)), 1, 'door', 'w8', 8), reducedMotion: true,
}, async (page) => {
  const house = await getHouse(page);
  const door = house.floors[1].openings[0];
  const wall = house.floors[1].walls.find(({ id }) => id === door.wallId);
  await open3D(page);
  await tap3D(page, 20, 5, 16.25);
  await pull(page, -5);
  assert.deepEqual(await getHouse(page), house);
  await tap3D(page, 20, 5, 16.25);
  await handle(page).press('ArrowDown');
  assert.match(await page.locator('.pull-reason').textContent(), /Holds up Floor 2/);
  assert.ok(wall);
});

appTest('a finger pulls a wall without turning the house', { ...options, touch: true, viewport: { width: 390, height: 844 } }, async (page) => {
  await button(page, '3D').tap();
  await settle(page);
  const spot = await at(page, 17, 5, 16.25);
  await page.touchscreen.tap(spot.x, spot.y);
  await settle(page);
  assert.equal(await handle(page).isVisible(), true);
  const corner = await at(page, 0, 0, 0);
  const from = await middle(handle(page));
  const scale = await perFoot(page);
  const touch = await touchInput(page);
  await touch('touchStart', [from.x, from.y]);
  for (let i = 1; i <= 6; i += 1) await touch('touchMove', [from.x, from.y + i * scale]);
  await touch('touchEnd');
  await settle(page);
  assert.deepEqual((await heights(page)).filter((height) => height !== 9), [3]);
  const after = await at(page, 0, 0, 0);
  assert.ok(Math.hypot(after.x - corner.x, after.y - corner.y) < 0.01);
  const box = await page.locator('.pull-panel:visible').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390);
  for (const name of ['Low', 'Half', 'Full', 'Done']) {
    const size = await button(page, name).boundingBox();
    assert.ok(size.height >= 44, `${name} is ${size.height}`);
  }
});

appTest('the plan shows which walls are not full height', options, async (page) => {
  await open3D(page);
  await tap3D(page, 17, 5, 16.25);
  await button(page, 'Low').click();
  await button(page, 'Plan').click();
  await settle(page);
  assert.equal(await handle(page).isVisible(), false);
  assert.deepEqual(await page.locator('.wall-height').allTextContents(), ['3.5 ft']);
  await button(page, 'Undo').click();
  assert.equal(await page.locator('.wall-height').count(), 0);
});

appTest('drawing upstairs over a low wall says that it is higher again', {
  house: setRoof({ ...single, floors: [{ ...single.floors[0], walls: single.floors[0].walls.map((wall, i) => (i ? wall : { ...wall, height: 3.5 })) }] }, 'none'),
  reducedMotion: true,
}, async (page) => {
  assert.ok((await heights(page)).includes(3.5));
  await page.evaluate((house) => window.houseBuilder.commit(house), copyOutsideWalls(addFloor(await getHouse(page))));
  assert.match(await page.getByRole('status').first().textContent(), /higher again/);
  assert.ok((await heights(page)).every((height) => height === 9));
});

appTest('a wall made taller than the screen brings the whole house back into view', options, async (page) => {
  await open3D(page);
  await tap3D(page, 24 - 0.25, 5, 8);
  const number = page.getByRole('spinbutton', { name: 'Height in feet' });
  await number.fill('16');
  await number.press('Enter');
  await page.waitForTimeout(600);
  for (const z of [0, 16]) assert.ok((await at(page, 24, 16, z)).y > 0, `the corner at ${z} is off the screen`);
  assert.equal(await handle(page).innerText(), '16 ft');
});
