import assert from 'node:assert/strict';
import { addBalcony, addFloor, addOpening, addRoom } from '../../src/edits.js';
import { setWallHeights } from '../../src/heights.js';
import { createHouse } from '../../src/house.js';
import { addPart, setCanopy, setSteps } from '../../src/outside.js';
import { isStraight } from '../../src/walls.js';
import { appTest, button, drag, getHouse, getLift, settle, touchInput } from './helpers.js';

const p = (x, z) => ({ x, z });
const room = addRoom(createHouse(), 0, p(0, 0), p(24, 16));
const wallAt = (house, x, z, floor = 0) => house.floors[floor].walls.find(({ a, b }) => isStraight(p(x, z), a, b));
const plain = addOpening(room, 0, 'door', wallAt(room, 12, 16).id, 12);
const door = plain.floors[0].openings[0].id;
const porch = setCanopy(setSteps(plain, door, {}), 0, door, {});
const options = { house: plain, reducedMotion: true };

const at = (page, x, y, z, floor = 0) => page.evaluate(([point, level]) => {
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
async function choose(page, name) {
  if (!(await button(page, name).isVisible())) {
    if (await button(page, 'Expand tools').isVisible()) await button(page, 'Expand tools').click();
    await button(page, 'Outside').click();
  }
  await button(page, name).click();
  await settle(page);
}
const opening = async (page) => (await getHouse(page)).floors[0].openings[0];
const parts = async (page) => (await getHouse(page)).outside?.parts ?? [];
async function middle(locator) {
  const { x, y, width, height } = await locator.boundingBox();
  return { x: x + width / 2, y: y + height / 2 };
}
// Drags something by some feet over the ground.
async function dragFeet(page, locator, x, z) {
  const [from, o, to] = [await middle(locator), await at(page, 0, 0, 0), await at(page, x, 0, z)];
  await drag(page, from, { x: from.x + to.x - o.x, y: from.y + to.y - o.y });
  await settle(page);
}
const dot = (page, i) => page.locator('.outside-dot').nth(i);

appTest('steps and a porch roof go on a tapped door, and their dots resize them', options, async (page) => {
  await open3D(page);
  await choose(page, 'Steps');
  await tap(page, 4, 5, 16.25);
  assert.match(await page.locator('.notice:visible').first().innerText(), /outside door/);
  await tap(page, 12, 3, 16.25);
  assert.deepEqual((await opening(page)).steps, { width: 6, landing: 4 });
  assert.equal((await getHouse(page)).outside.height, 2);
  // The front one changes the depth, and a side one the width on both sides.
  await dragFeet(page, dot(page, 2), 0, 2);
  assert.deepEqual((await opening(page)).steps, { width: 6, landing: 6 });
  const before = (await opening(page)).steps.width;
  const outwards = (await middle(dot(page, 1))).x > (await middle(dot(page, 0))).x ? 1 : 0;
  await dragFeet(page, dot(page, outwards), 1, 0);
  assert.equal((await opening(page)).steps.width, before + 2);
  await button(page, 'Posts').click();
  assert.equal((await opening(page)).steps.rail, 'posts');
  await button(page, 'Open').click();
  assert.ok(!('rail' in (await opening(page)).steps));
  await choose(page, 'Porch roof');
  await tap(page, 12, 3, 16.25);
  await button(page, 'Flat').click();
  await page.getByLabel('Depth in feet', { exact: true }).fill('7');
  await page.keyboard.press('Enter');
  assert.deepEqual((await opening(page)).canopy, { width: 6, depth: 7, style: 'flat', posts: true });
  await page.keyboard.press('Delete');
  assert.ok(!(await opening(page)).canopy);
  await button(page, 'Undo').click();
  assert.equal((await opening(page)).canopy.depth, 7);
});

appTest('undoing the first steps takes the height and the grass back, and closes the panel', options, async (page) => {
  await open3D(page);
  await choose(page, 'Steps');
  await tap(page, 12, 3, 16.25);
  await button(page, 'Undo').click();
  assert.deepEqual(await getHouse(page), plain);
  assert.equal(await page.locator('.outside').isVisible(), false);
  await button(page, 'Redo').click();
  assert.ok((await opening(page)).steps);
});

appTest('a path is drawn from the steps and a railing along the ground, without turning the house', { ...options, house: porch }, async (page) => {
  await open3D(page);
  await choose(page, 'Path');
  const corner = await at(page, 0, 0, 0);
  await drag(page, await at(page, 12.2, -2, 23.5), await at(page, 12.3, -2, 33));
  await settle(page);
  // It starts at the last step and runs straight.
  assert.deepEqual((await parts(page))[0], { id: (await parts(page))[0].id, type: 'path', a: p(12, 23.25), b: p(12, 33), width: 4 });
  assert.deepEqual(await at(page, 0, 0, 0), corner);
  await choose(page, 'Railing');
  await drag(page, await at(page, 26, -2, 20), await at(page, 32, -2, 20));
  await settle(page);
  assert.deepEqual((await parts(page))[1].b, p(32, 20));
  await button(page, 'Glass').click();
  assert.equal((await parts(page))[1].style, 'glass');
  // The arrow keys move it, and Escape stops a drag.
  await page.locator('.outside-body').focus();
  await page.keyboard.press('ArrowRight');
  assert.notDeepEqual((await parts(page))[1].a, p(26, 20));
  const now = await getHouse(page);
  const from = await middle(page.locator('.outside-body'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual(await getHouse(page), now);
});

appTest('trees and bushes are planted tap by tap, and can be moved, resized and deleted', options, async (page) => {
  await open3D(page);
  await choose(page, 'Tree');
  await tap(page, 30, -0.5, 8);
  await tap(page, 30, -0.5, 20);
  assert.equal((await parts(page)).length, 2);
  await tap(page, 12, 9, 8);
  assert.equal((await parts(page)).length, 2, 'not in the house');
  await page.keyboard.press('Escape');
  await tap(page, 30, 0.5, 20);
  const [, { x, z }] = await parts(page);
  await dragFeet(page, page.locator('.outside-body'), 3, 2);
  assert.deepEqual([(await parts(page))[1].x, (await parts(page))[1].z], [x + 3, z + 2]);
  await button(page, 'Pine').click();
  const top = await middle(dot(page, 0));
  await drag(page, top, { x: top.x, y: top.y - 40 });
  await settle(page);
  const [, tree] = await parts(page);
  assert.ok(tree.size > 15 && tree.style === 'pine', JSON.stringify(tree));
  await button(page, 'Delete tree').click();
  assert.equal((await parts(page)).length, 1);
  // It can't be dragged into the house.
  await tap(page, 30, 0.5, 8);
  await dragFeet(page, page.locator('.outside-body'), -14, 0);
  assert.ok((await parts(page))[0].x > 24);
});

appTest('the grass and the height of the house are set in the panel', options, async (page) => {
  await open3D(page);
  await button(page, 'Outside').click();
  await button(page, 'Grass').click();
  await page.getByLabel('House height above the ground in feet', { exact: true }).fill('3');
  await page.keyboard.press('Enter');
  assert.deepEqual((await getHouse(page)).outside, { grass: true, height: 3 });
  await page.getByLabel('House height above the ground in feet', { exact: true }).fill('50');
  await page.keyboard.press('Enter');
  assert.equal((await getHouse(page)).outside.height, 4);
  // A wall can be picked as before, which closes the panel.
  await tap(page, 4, 5, 16.25);
  assert.equal(await page.locator('.pull-handle').isVisible(), true);
  assert.equal(await button(page, 'Grass').isVisible(), false);
});

const low = setWallHeights(porch, 0, [wallAt(porch, 0, 8).id], 3);
appTest('a railing goes on low walls, steps and balconies', { ...options, house: low }, async (page) => {
  await open3D(page);
  await choose(page, 'Railing');
  const wall = async () => (await getHouse(page)).floors[0].walls.find(({ height }) => height === 3);
  await tap(page, 0, 3, 12);
  assert.equal((await wall()).rail, 'bars');
  await button(page, 'Glass').click();
  assert.equal((await wall()).rail, 'glass');
  await button(page, 'Delete railing').click();
  assert.ok(!('rail' in (await wall())));
  await choose(page, 'Railing');
  await tap(page, 12, -1, 22.7);
  assert.equal((await opening(page)).steps.rail, 'bars');
});

const upstairs = addRoom(addFloor(addRoom(createHouse(), 0, p(0, 0), p(24, 20))), 1, p(0, 0), p(24, 14));
const balcony = addBalcony(upstairs, 1, p(4, 14), p(20, 18));
appTest('a balcony gets another railing but is not deleted here', { ...options, house: balcony }, async (page) => {
  assert.equal(balcony.floors[1].balconies.length, 1);
  await open3D(page);
  await tap(page, 12, 10, 16, 0);
  assert.equal(await button(page, 'Plain').isVisible(), true);
  await button(page, 'Bars').click();
  const deck = async () => (await getHouse(page)).floors[1].balconies[0];
  assert.equal((await deck()).rail, 'bars');
  await page.keyboard.press('Delete');
  assert.equal((await deck()).rail, 'bars');
  await button(page, 'Plain').click();
  assert.ok(!('rail' in (await deck())));
});

appTest('on a phone, parts are placed by touch and a second finger stops a path', {
  ...options, house: porch, touch: true, viewport: { width: 390, height: 844 },
}, async (page) => {
  const touch = await touchInput(page);
  await button(page, '3D').tap();
  await settle(page);
  if (await button(page, 'Expand tools').isVisible()) await button(page, 'Expand tools').tap();
  await button(page, 'Outside').tap();
  await button(page, 'Bush').tap();
  await settle(page);
  const spot = await at(page, 4, -2, 20);
  await page.touchscreen.tap(spot.x, spot.y);
  await settle(page);
  assert.equal((await parts(page)).length, 1);
  await button(page, 'Path').tap();
  const [a, b] = (await Promise.all([at(page, 12, -2, 23.5), at(page, 12, -2, 30)])).map(({ x, y }) => [x, y]);
  await touch('touchStart', a);
  await touch('touchMove', b);
  await touch('touchStart', b, [b[0] + 60, b[1]]);
  await touch('touchEnd');
  await settle(page);
  assert.equal((await parts(page)).length, 1);
  await touch('touchStart', a);
  await touch('touchMove', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  await touch('touchMove', b);
  await touch('touchEnd');
  await settle(page);
  assert.equal((await parts(page)).length, 2);
  // Everything in the panels is on the screen and large enough for a finger.
  const fits = async (names) => {
    for (const name of names) {
      const { x, width, height } = await button(page, name).boundingBox();
      assert.ok(x >= 0 && x + width <= 390 && width >= 40 && height >= 44, `${name} ${x} ${width} ${height}`);
    }
  };
  await fits(['Delete path', 'Done']);
  await button(page, 'Done').tap();
  await button(page, 'Expand tools').tap();
  await button(page, 'Outside').tap();
  await fits(['Railing', 'Steps', 'Porch roof', 'Path', 'Tree', 'Bush', 'Grass', 'Done']);
});

const planted = addPart(porch, 'tree', p(34, 10));
appTest('adding something far away keeps the view, and other views show the parts', { ...options, house: planted }, async (page) => {
  await open3D(page);
  await button(page, 'Outside').click();
  const before = await at(page, 0, 0, 0);
  await button(page, 'Tree').click();
  await tap(page, -8, -2, 20);
  assert.deepEqual(await at(page, 0, 0, 0), before);
  await page.keyboard.press('Escape');
  for (const name of ['Cutaway', 'Sunlight']) {
    if (!(await button(page, name).isVisible())) await button(page, 'Expand tools').click();
    await button(page, name).click();
    await settle(page);
  }
  await button(page, 'Walk').click();
  await settle(page);
  await page.keyboard.press('Escape');
  await button(page, 'Plan').click();
  await settle(page);
  assert.equal(await getLift(page), 0);
});
