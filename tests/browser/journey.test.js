import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { copyOutsideWalls, setRoof } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import { createHouse } from '../../src/house.js';
import { effectiveRoof } from '../../src/model/roof.js';
import { findRooms } from '../../src/rooms.js';
import { serializeHouse } from '../../src/storage.js';
import { appTest, button, differentPixels, getHouse, menuItem, settle, touchInput } from './helpers.js';

// Builds a whole house the way a person would, with a mouse and keys or with a finger, using
// only what shows on the screen. The house data is read just to compare it.

const SWIPE_STEPS = 8;

// What a person does with a mouse and a keyboard.
async function byMouse(page) {
  return {
    press: (control) => control.click(),
    tap: ({ x, y }) => page.mouse.click(x, y),
    async drag(from, to) {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: SWIPE_STEPS });
      await page.mouse.up();
    },
    async chooseFrom(menu, name) {
      await button(page, menu).focus();
      await page.keyboard.press('Enter');
      const item = menuItem(page, name);
      for (let i = 0; i < 4 && !(await item.evaluate((one) => one === document.activeElement)); i += 1) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
    },
  };
}

// And with a finger.
async function byTouch(page) {
  const touch = await touchInput(page);
  return {
    press: (control) => control.tap(),
    tap: ({ x, y }) => page.touchscreen.tap(x, y),
    async drag(from, to) {
      await touch('touchStart', [from.x, from.y]);
      for (let i = 1; i <= SWIPE_STEPS; i += 1) {
        await touch('touchMove', [from.x + ((to.x - from.x) * i) / SWIPE_STEPS, from.y + ((to.y - from.y) * i) / SWIPE_STEPS]);
      }
      await touch('touchEnd');
    },
    async chooseFrom(menu, name) {
      await button(page, menu).tap();
      await menuItem(page, name).tap();
    },
  };
}

const waitForSlider = (page, value) =>
  page.waitForFunction((wanted) => document.querySelector('.slider input').value === wanted, value);

const DEVICES = {
  'a mouse and keys': { input: byMouse, options: { viewport: { width: 1280, height: 800 } } },
  'a finger on a tablet': { input: byTouch, options: { viewport: { width: 820, height: 1180 }, touch: true } },
};

for (const [device, { input, options }] of Object.entries(DEVICES)) {
  appTest(`a two-room house is drawn, lifted, saved and opened again with ${device}`, { house: null, ...options }, async (page) => {
    const { press, tap, drag, chooseFrom } = await input(page);
    page.setDefaultTimeout(6000);
    const tool = async (name) => {
      const target = button(page, name);
      if (!(await target.isVisible()) && await button(page, 'Expand tools').isVisible()) {
        await press(button(page, 'Expand tools'));
      }
      await press(target);
    };
    const paper = await page.locator('canvas').boundingBox();
    // A spot on the paper, counted from its middle in parts of its width.
    const at = (across, down) => ({
      x: paper.x + paper.width * (0.5 + across), y: paper.y + paper.height / 2 + paper.width * down,
    });
    const [left, middle, right, top, bottom] = [-0.3, 0, 0.2, -0.18, 0.18];

    // Two rooms that share a wall.
    await tool('Room');
    await drag(at(left, top), at(middle, bottom));
    await drag(at(middle, top), at(right, bottom));
    let house = await getHouse(page);
    assert.equal(house.floors[0].walls.length, 7);
    assert.equal(findRooms(house.floors[0].walls).length, 2);

    await tool('Door');
    await tap(at(-0.2, bottom));
    await tap(at(middle, 0.03));
    await tool('Window');
    await tap(at(-0.15, top));
    await tap(at(right, 0));
    await tool('Stairs');
    await tap(at(-0.22, 0));
    house = await getHouse(page);
    assert.deepEqual(house.floors[0].openings.map(({ type }) => type), ['door', 'door', 'window', 'window']);
    assert.equal(new Set(house.floors[0].openings.map(({ wallId }) => wallId)).size, 4, 'each is on a wall of its own');
    assert.equal(house.stairs.length, 1);

    assert.equal(house.floors.length, 2, 'stairs add the next floor');
    await chooseFrom('Floor 1', 'Floor 2');
    await tool('Copy outside walls');
    house = await getHouse(page);
    assert.equal(house.floors[1].walls.length, 4);
    assert.equal(house.floors[1].openings.length, 0);

    await tool('3D');
    await waitForSlider(page, '1');
    await tool('Roof');
    await chooseFrom('Whole roof', 'Gable');
    await tool('Done');
    house = await getHouse(page);
    assert.equal(house.roof, 'gable');
    assert.equal(effectiveRoof(house), 'gable', 'it fits this house');
    const lifted = await page.locator('canvas').screenshot();
    await drag(at(0.1, 0.1), at(-0.1, 0.1));
    await settle(page);
    assert.ok(await differentPixels(page, lifted, await page.locator('canvas').screenshot()) > 1000, 'the house turns');
    assert.deepEqual(await getHouse(page), house);

    const download = page.waitForEvent('download');
    await chooseFrom('File', 'Save a copy');
    const file = await (await download).path();
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), house);

    await page.reload();
    await button(page, '3D').waitFor();
    assert.deepEqual(await getHouse(page), house, 'it is still there after a reload');

    await chooseFrom('File', 'New');
    await press(page.getByRole('dialog').getByRole('button', { name: 'Replace' }));
    await page.getByText('Drag to draw a ').waitFor();
    assert.deepEqual(await getHouse(page), createHouse());
    const chooser = page.waitForEvent('filechooser');
    await chooseFrom('File', 'Open');
    await (await chooser).setFiles(file);
    await page.waitForFunction(() => document.querySelector('.start').hidden);
    assert.deepEqual(await getHouse(page), house, 'the file holds all of it');
    assert.equal(await page.locator('.notice').count(), 0);
  });
}

appTest('a phone opens a house file and turns the house, with no sideways scrolling', {
  house: null, viewport: { width: 375, height: 812 }, touch: true,
}, async (page) => {
  const { drag, chooseFrom } = await byTouch(page);
  const noSideways = async () => {
    await page.evaluate(() => window.scrollTo(100, 0));
    assert.deepEqual(await page.evaluate(() => [document.documentElement.scrollWidth, window.scrollX]), [375, 0]);
  };
  await noSideways();
  const chooser = page.waitForEvent('filechooser');
  await chooseFrom('File', 'Open');
  const house = setRoof(copyOutsideWalls(exampleHouse()), 'hip');
  await (await chooser).setFiles({ name: 'house.house.json', mimeType: 'application/json', buffer: Buffer.from(serializeHouse(house)) });
  await page.waitForFunction(() => document.querySelector('.start').hidden);
  assert.deepEqual(await getHouse(page), house);
  await noSideways();
  await button(page, '3D').tap();
  await waitForSlider(page, '1');
  await noSideways();
  const before = await page.locator('canvas').screenshot();
  await drag({ x: 80, y: 350 }, { x: 280, y: 350 });
  await settle(page);
  assert.ok(await differentPixels(page, before, await page.locator('canvas').screenshot()) > 1000, 'the house turns');
  assert.deepEqual(await getHouse(page), house);
  await noSideways();
});
