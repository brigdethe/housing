import assert from 'node:assert/strict';
import { addCutout } from '../../src/cutouts.js';
import { addFloor, addOpening, addRoom, copyOutsideWalls } from '../../src/edits.js';
import { createHouse } from '../../src/house.js';
import { isStraight } from '../../src/walls.js';
import { appTest, button, getHouse, getLift, settle, touchInput } from './helpers.js';

const p = (x, z) => ({ x, z });
const room = addRoom(createHouse(), 0, p(0, 0), p(24, 16));
const wallAt = (house, x, z, floor = 0) => house.floors[floor].walls.find(({ a, b }) => isStraight(p(x, z), a, b));
// The wall that faces the camera, at z = 16.
const front = wallAt(room, 12, 16);
const along = (x) => (front.a.x === 0 ? x : 24 - x);
const withHole = (type, x = 12, house = room) => addCutout(house, 0, type, front.id, along(x));
const options = { house: room, reducedMotion: true };
const hole = async (page, floor = 0) => {
  const o = (await getHouse(page)).floors[floor].openings.at(-1);
  return o && { ...o, x: along(o.offset) };
};
const at = (page, x, y, z = 16, floor = 0) => page.evaluate(([point, level]) => {
  const { view } = window.houseBuilder;
  const { left, top } = view.canvas.getBoundingClientRect();
  const { x, y } = view.toScreen(point, level);
  return { x: x + left, y: y + top };
}, [{ x, y, z }, floor]);
async function tap(page, ...point) {
  const { x, y } = await at(page, ...point);
  await page.mouse.click(x, y);
  await settle(page);
}
async function open3D(page) {
  await button(page, '3D').click();
  assert.equal(await getLift(page), 1);
  await settle(page);
}
const body = (page) => page.locator('.cut-body');
async function middle(locator) {
  const { x, y, width, height } = await locator.boundingBox();
  return { x: x + width / 2, y: y + height / 2 };
}
// Drags something by some feet along the front wall and up.
async function dragFeet(page, locator, x, y) {
  const [from, o, to] = [await middle(locator), await at(page, 0, 0), await at(page, x, y)];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + to.x - o.x, from.y + to.y - o.y, { steps: 10 });
  await page.mouse.up();
  await settle(page);
}

appTest('an arch is cut where the wall was tapped, then moved and resized, each as one step', options, async (page) => {
  await open3D(page);
  await tap(page, 6, 5, 16.25);
  await button(page, 'Cut out').click();
  await button(page, 'Arch').click();
  await settle(page);
  assert.deepEqual([(await hole(page)).type, (await hole(page)).x], ['arch', 6]);
  assert.equal(await page.locator('.pull-handle').isVisible(), false);
  const corner = await at(page, 0, 0, 0);
  await dragFeet(page, body(page), 5, 1);
  let now = await hole(page);
  assert.deepEqual([now.x, now.sill, now.width, now.height], [11, 1, 4, 7]);
  assert.deepEqual(await at(page, 0, 0, 0), corner, 'the house did not turn');
  // The top dot changes the height, and a side dot the width with the other side in place.
  await dragFeet(page, page.locator('.cut-dot.upright').first(), 0, -2);
  now = await hole(page);
  assert.deepEqual([now.x, now.sill, now.width, now.height], [11, 1, 4, 5]);
  const rights = await Promise.all([0, 1].map((i) => middle(page.locator('.cut-dot.across').nth(i))));
  await dragFeet(page, page.locator('.cut-dot.across').nth(rights[0].x > rights[1].x ? 0 : 1), 3, 0);
  now = await hole(page);
  assert.deepEqual([now.x, now.width], [12.5, 7]);
  for (let i = 0; i < 4; i += 1) await button(page, 'Undo').click();
  assert.equal(await hole(page), undefined);
  assert.equal(await body(page).isVisible(), false);
  await button(page, 'Redo').click();
  assert.equal((await hole(page)).type, 'arch');
});

appTest('a hole is picked by tapping through it, changed with numbers and shapes, and deleted', {
  ...options, house: withHole('rectangle'),
}, async (page) => {
  await open3D(page);
  await tap(page, 12, 5);
  assert.equal(await body(page).isVisible(), true);
  const type = async (name, value) => {
    const input = page.getByRole('spinbutton', { name });
    await input.fill(value);
    await input.press('Enter');
    await settle(page);
  };
  await type('Width in feet', '6.25');
  assert.equal((await hole(page)).width, 6.25);
  await type('Height in feet', '50');
  assert.equal((await hole(page)).height, 5.5);
  assert.equal(await page.getByRole('spinbutton', { name: 'Height in feet' }).inputValue(), '5.5');
  await type('Distance from the floor in feet', '0');
  assert.equal((await hole(page)).sill, 0);
  await button(page, 'Circle').click();
  const circle = await hole(page);
  assert.equal(circle.width, circle.height);
  assert.equal(await page.getByRole('spinbutton', { name: 'Height in feet' }).isVisible(), false);
  await body(page).press('ArrowUp');
  assert.equal((await hole(page)).sill, circle.sill + 0.5);
  const x = (await middle(body(page))).x;
  await body(page).press('ArrowRight');
  assert.ok((await middle(body(page))).x > x);
  await page.keyboard.press('Delete');
  assert.equal(await hole(page), undefined);
  assert.equal(await body(page).isVisible(), false);
  await button(page, 'Undo').click();
  assert.equal((await hole(page)).type, 'circle');
  await tap(page, 12, 4);
  await button(page, 'Delete cutout').click();
  assert.equal(await hole(page), undefined);
});

appTest('Escape puts a dragged hole back, and then lets go of it', { ...options, house: withHole('circle') }, async (page) => {
  await open3D(page);
  await tap(page, 12, 4.5);
  const house = await getHouse(page);
  const from = await middle(body(page));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 80, from.y - 20, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await settle(page);
  assert.deepEqual(await getHouse(page), house);
  assert.equal(await body(page).isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await body(page).isVisible(), false);
});

appTest('holes stay clear of doors and line up with the one below', {
  ...options, house: copyOutsideWalls(addFloor(addOpening(withHole('rectangle', 7), 0, 'door', front.id, along(14)))),
}, async (page) => {
  await open3D(page);
  await tap(page, 7.8, 15, 16.25, 0);
  await button(page, 'Cut out').click();
  await button(page, 'Arch').click();
  await settle(page);
  const above = (await getHouse(page)).floors[1].openings[0];
  const wall = wallAt(await getHouse(page), 12, 16, 1);
  assert.equal(wall.a.x === 0 ? above.offset : 24 - above.offset, 7);
  await button(page, 'Done').click();
  await tap(page, 7, 5);
  const rights = await Promise.all([0, 1].map((i) => middle(page.locator('.cut-dot.across').nth(i))));
  await dragFeet(page, page.locator('.cut-dot.across').nth(rights[0].x > rights[1].x ? 0 : 1), 12, 0);
  const [rectangle] = (await getHouse(page)).floors[0].openings;
  assert.deepEqual([rectangle.width, along(rectangle.offset)], [7.5, 8.75]);
});

appTest('a finger cuts and moves a hole on a phone', { ...options, touch: true, viewport: { width: 390, height: 844 } }, async (page) => {
  await button(page, '3D').tap();
  await settle(page);
  const spot = await at(page, 12, 5, 16.25);
  await page.touchscreen.tap(spot.x, spot.y);
  await button(page, 'Cut out').tap();
  await button(page, 'Circle').tap();
  await settle(page);
  assert.equal((await hole(page)).x, 12);
  const corner = await at(page, 0, 0, 0);
  const [from, o, to] = [await middle(body(page)), await at(page, 0, 0), await at(page, 4, 0)];
  const touch = await touchInput(page);
  await touch('touchStart', [from.x, from.y]);
  for (let i = 1; i <= 8; i += 1) await touch('touchMove', [from.x + ((to.x - o.x) * i) / 8, from.y + ((to.y - o.y) * i) / 8]);
  await touch('touchEnd');
  await settle(page);
  assert.equal((await hole(page)).x, 16);
  assert.deepEqual(await at(page, 0, 0, 0), corner);
  const box = await page.locator('.cut-panel').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390);
  for (const name of ['Arch', 'Circle', 'Rectangle', 'Delete cutout']) assert.ok((await button(page, name).last().boundingBox()).height >= 44, name);
});

appTest('a hole can be picked, moved and deleted in Plan', { ...options, house: withHole('arch') }, async (page) => {
  const screen = (x, z) => page.evaluate((q) => window.houseBuilder.view.planToScreen(q), p(x, z));
  const spot = await screen(12, 16);
  await page.mouse.click(spot.x, spot.y);
  await settle(page);
  const to = await screen(6, 16);
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await settle(page);
  assert.equal((await hole(page)).x, 6);
  await page.keyboard.press('Delete');
  assert.equal(await hole(page), undefined);
});
