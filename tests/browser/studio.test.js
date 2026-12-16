import assert from 'node:assert/strict';
import { exampleHouse } from '../../src/example.js';
import { serializeHouse } from '../../src/storage.js';
import { appTest, button, getHouse, getLift, settle, waitForLift } from './helpers.js';

const key = 'house-builder:current';
const drawing = exampleHouse();
const saved = serializeHouse(drawing);
const tablet = { width: 820, height: 1180 };

appTest('desktop controls leave the canvas clear with the tools expanded', {}, async (page) => {
  await button(page, 'Minimize tools').waitFor();
  const dock = await page.locator('.dock').boundingBox();
  assert.ok(dock.height <= 44 && dock.width <= 500);
  assert.ok((await page.locator('.essentials').boundingBox()).height <= 36);
});

appTest('a saved plan opens untouched with working selection, compact tools and floor menu', {
  viewport: tablet, house: null, touch: true, reducedMotion: true,
  setup: (page) => page.addInitScript(([key, value]) => localStorage.setItem(key, value), [key, saved]),
}, async (page) => {
  page.setDefaultTimeout(6000);
  await button(page, 'Select').waitFor();
  assert.equal(await button(page, 'Select').getAttribute('aria-pressed'), 'true');
  const label = await page.locator('.room-label:visible').first().boundingBox();
  await page.touchscreen.tap(label.x + label.width / 2, label.y + label.height / 2);
  await settle(page);
  assert.equal(await page.evaluate(() => window.houseBuilder.selection?.kind), 'room');
  assert.equal(await page.locator('.paint-selection .chosen[d]').count(), 1);
  const ruler = page.getByRole('button', { name: /Edit room/ });
  assert.equal(await ruler.innerText(), '');
  assert.ok((await page.locator('.edit-row').boundingBox()).height <= 36);
  await ruler.tap();
  assert.ok(await page.getByRole('dialog').isVisible());
  await page.keyboard.press('Escape');
  await button(page, 'Expand tools').tap();
  await button(page, 'Wall').tap();
  assert.equal(await page.getByRole('button', { name: 'Exact size' }).count(), 0);
  assert.ok(await button(page, 'Expand tools').isVisible());
  assert.equal(await page.locator('.paint-selection .chosen[d]').count(), 0);
  await button(page, 'Floor 1').tap();
  assert.ok(await page.getByRole('menuitemradio', { name: 'Floor 2' }).isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate((name) => localStorage.getItem(name), key), saved);
  assert.deepEqual(await getHouse(page), drawing);
});

appTest('Materials opens directly from Plan, records edits, and Walk needs no View menu', {
  viewport: { width: 1182, height: 732 }, touch: true,
}, async (page) => {
  page.setDefaultTimeout(7000);
  await button(page, 'Materials').tap();
  await button(page, 'Brick').tap();
  assert.equal(await getLift(page), 1);
  assert.equal((await getHouse(page)).materials.wall.finish, 'brick');
  await button(page, 'Close materials').tap();
  await button(page, 'Undo').tap();
  assert.deepEqual(await getHouse(page), drawing);
  await button(page, 'Plan').tap();
  await waitForLift(page, 0);
  await button(page, 'Walk').tap();
  await button(page, 'Exit walk').tap();
  await button(page, 'Plan').tap();
  await waitForLift(page, 0);
  assert.deepEqual(await getHouse(page), drawing);
});

appTest('the palette fits a small phone and keeps 3D controls available after folding', {
  viewport: { width: 375, height: 812 }, touch: true, reducedMotion: true,
}, async (page) => {
  page.setDefaultTimeout(6000);
  assert.ok((await page.locator('.essentials').boundingBox()).height <= 36);
  assert.ok((await page.locator('.dock').boundingBox()).height <= 80);
  // The edges of the touch targets outside the compact bars must still respond.
  const reachable = await page.locator('.essentials button:visible, .dock button:visible').evaluateAll(
    (buttons) => buttons.every((el) => {
      const rect = el.getBoundingClientRect();
      return [rect.top + 1, rect.bottom - 1].every((y) =>
        el.contains(document.elementFromPoint(rect.left + rect.width / 2, y)));
    }),
  );
  assert.ok(reachable);
  await button(page, 'Minimize tools').tap();
  await button(page, 'Expand tools').tap();
  await button(page, '3D').tap();
  await button(page, 'Cutaway').tap();
  assert.equal(await button(page, 'Cutaway').getAttribute('aria-pressed'), 'true');
  await button(page, 'Sunlight').tap();
  assert.ok(await page.getByRole('slider', { name: 'Sun direction' }).isVisible());
  await page.keyboard.press('Escape');
  await button(page, 'Materials').tap();
  await button(page, 'Oak').tap();
  await button(page, 'Close materials').tap();
  await button(page, 'Expand tools').tap();
  await button(page, 'Roof').tap();
  await button(page, 'Done').tap();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
});
