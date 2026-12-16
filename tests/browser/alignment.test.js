import assert from 'node:assert/strict';
import { createHouse } from '../../src/house.js';
import { addColumn } from '../../src/edits.js';
import { appTest, button, getHouse, settle, toScreen, touchInput } from './helpers.js';

const p = (x, z) => ({ x, z });
const house = addColumn(addColumn(createHouse(), 0, p(-8, 0)), 0, p(0, 0));

for (const touch of [false, true]) {
  const options = touch ? { touch, viewport: { width: 390, height: 844 }, reducedMotion: true } : {};
  appTest('temporary spacing and live conflict on ' + (touch ? 'phone' : 'desktop'), { house: createHouse(), ...options }, async (page) => {
    const action = touch ? await touchInput(page) : null;
    const point = async (x, z) => {
      const at = await toScreen(page, p(x, z));
      return [Math.round(at.x), Math.round(at.y)];
    };
    const move = async (x, z) => {
      const at = await point(x, z);
      if (touch) await action('touchMove', at);
      else await page.mouse.move(...at);
      await settle(page);
    };
    const invalid = () => page.locator('.unsupported path').getAttribute('d');
    const intervals = page.locator('.snap-spacing:visible');
    await button(page, 'Column').click();
    for (const x of [-8, 0]) {
      const at = await point(x, 0);
      if (touch) await page.touchscreen.tap(...at);
      else await page.mouse.click(...at);
      await settle(page);
    }
    assert.deepEqual(await getHouse(page), house);
    if (touch) await action('touchStart', await point(5, 4));
    else {
      await move(5, 4);
      await page.mouse.down();
    }
    await move(8.1, 0.1);
    assert.deepEqual(await intervals.allTextContents(), [`8' 0"`, `8' 0"`]);
    assert.ok(await page.locator('.snap-guide:visible').count());
    await move(0, 0);
    assert.ok(await invalid());
    await move(-4, 0);
    assert.equal(await invalid(), null);
    assert.deepEqual(await intervals.allTextContents(), [`4' 0"`, `4' 0"`]);
    assert.deepEqual(await getHouse(page), house);
    if (touch) await action('touchEnd');
    else {
      await page.keyboard.press('Escape');
      await page.mouse.up();
    }
    await settle(page);
    assert.equal(await intervals.count(), 0);
    assert.equal(await page.locator('.snap-guide:visible').count(), 0);
    assert.deepEqual(await getHouse(page), touch ? addColumn(house, 0, p(-4, 0)) : house);
  });
}

appTest('short vertical spacing labels remain separate on a phone, including at the left edge', {
  house: createHouse(), touch: true, viewport: { width: 390, height: 844 }, reducedMotion: true,
}, async (page) => {
  const action = await touchInput(page);
  const point = async (x, z) => {
    const at = await toScreen(page, p(x, z));
    return [Math.round(at.x), Math.round(at.y)];
  };
  await button(page, 'Column').click();
  for (const x of [0, -20]) {
    for (const z of [-4, 0]) await page.touchscreen.tap(...await point(x, z));
    await action('touchStart', await point(6, 3));
    await action('touchMove', await point(x, -2));
    await settle(page);
    const labels = page.locator('.snap-spacing:visible');
    assert.deepEqual(await labels.allTextContents(), [`2' 0"`, `2' 0"`]);
    const [a, b] = await labels.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    assert.ok(a.right <= b.left || b.right <= a.left);
    assert.ok(Math.min(a.left, b.left) >= 0 && Math.max(a.right, b.right) <= 390);
    await action('touchEnd');
  }
});
