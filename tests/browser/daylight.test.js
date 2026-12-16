import assert from 'node:assert/strict';
import { duplicateFloor, setRoof } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import { appTest, button, differentPixels, getHouse, setLift, settle } from './helpers.js';

const house = setRoof(duplicateFloor(exampleHouse(), 1), 'gable');
const shot = async (page) => {
  await page.keyboard.press('Escape');
  await settle(page);
  const rect = await page.locator('canvas').boundingBox();
  return page.screenshot({ clip: { ...rect, height: rect.height - 80 } });
};

appTest('sun angles move cast shadows outside the sketch and Flat restores unlit geometry', {
  house, reducedMotion: true,
}, async (page) => {
  const view = button(page, 'View');
  await setLift(page, 1);
  await button(page, 'Close message').click();
  const sketch = await shot(page);
  await view.click();
  await page.getByLabel('Sunlight').check();
  const lit = await shot(page);
  await view.click();
  await page.getByLabel('Sun direction').press('Home');
  const turned = await shot(page);
  // A changed façade alone cannot satisfy this. Look for the sunlit
  // background turning dark or the reverse as the shadow sweeps past.
  const ground = await page.evaluate(async (shots) => {
    const [a, b] = await Promise.all(shots.map(async (data) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    }));
    const paper = (pixels, i) => pixels[i] === 238 && pixels[i + 1] === 234 && pixels[i + 2] === 226;
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      if ((paper(a, i) && b[i] < 200) || (paper(b, i) && a[i] < 200)) count++;
    }
    return count;
  }, [lit, turned].map((image) => image.toString('base64')));
  assert.ok(ground > 2000);
  await view.click();
  await page.getByLabel('Sun elevation').press('End');
  const high = await shot(page);
  assert.ok(await differentPixels(page, turned, high) > 2000);
  await view.click();
  await page.getByLabel('Cutaway').check();
  const cut = await shot(page);
  assert.ok(await differentPixels(page, high, cut) > 2000);
  await view.click();
  await page.getByLabel('Explode').check();
  assert.ok(await differentPixels(page, cut, await shot(page)) > 2000);
  await setLift(page, 0);
  assert.equal(await page.locator('.sun-options input').count(), 0);
  await setLift(page, 1);
  assert.equal(await differentPixels(page, sketch, await shot(page)), 0);
  assert.deepEqual(await getHouse(page), house);
  await view.click();
  await page.getByLabel('Sunlight').check();
  assert.equal(await page.getByLabel('Sun direction').inputValue(), '0');
  assert.equal(await page.getByLabel('Sun elevation').inputValue(), '85');
});

appTest('touch materials tint, reset and undo at full lift without sunlight', {
  house, reducedMotion: true, viewport: { width: 375, height: 812 }, touch: true,
}, async (page) => {
  await setLift(page, 1);
  await button(page, 'Close message').tap();
  const sketch = await shot(page);
  await button(page, 'View').tap();
  await button(page, 'Materials').tap();
  await page.getByLabel('Wall material').selectOption('brick');
  await page.getByLabel('Wall color').fill('#7a271a');
  const painted = await getHouse(page);
  assert.deepEqual(painted.materials.wall, { finish: 'brick', color: '#7a271a' });
  assert.ok(await differentPixels(page, sketch, await shot(page)) > 500);
  await button(page, 'View').tap();
  await button(page, 'Materials').tap();
  await button(page, 'Reset materials').tap();
  assert.deepEqual(await getHouse(page), house);
  await button(page, 'Undo').tap();
  assert.deepEqual(await getHouse(page), painted);
  await button(page, 'Redo').tap();
  assert.deepEqual(await getHouse(page), house);
});
