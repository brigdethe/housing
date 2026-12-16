import assert from 'node:assert/strict';
import { addFloor, duplicateFloor, setRoof } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import { appTest, button, commit, differentPixels, getHouse, menuItem, setLift, settle } from './helpers.js';

const house = setRoof(duplicateFloor(exampleHouse(), 1), 'gable');
const shot = async (page) => {
  await settle(page);
  const { x, y, width, height } = await page.locator('canvas').boundingBox();
  return page.screenshot({ clip: { x, y, width, height: height - 80 } });
};

appTest('keyboard cutaway changes rendered walls, follows orbit and restores the original drawing', {
  house, reducedMotion: true,
}, async (page) => {
  const view = button(page, 'View');
  await setLift(page, 0.75);
  assert.equal(await view.isVisible(), false);
  await setLift(page, 1);
  await button(page, 'Close message').click();
  const before = await shot(page);
  await view.press('Enter');
  const cut = page.getByRole('checkbox', { name: 'Cutaway' });
  assert.ok(await cut.evaluate((el) => el === document.activeElement));
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');
  assert.ok(await view.evaluate((el) => el === document.activeElement));
  const after = await shot(page);
  assert.ok(await differentPixels(page, before, after) > 2000);
  assert.ok(!await page.evaluate(() => window.houseBuilder.shownParts.includes('Roof')));
  await page.evaluate(() => window.houseBuilder.view.turnBy(450, 0));
  const turned = await shot(page);
  assert.ok(await differentPixels(page, after, turned) > 2000);
  await view.click();
  await cut.uncheck();
  await page.keyboard.press('Escape');
  assert.ok(await differentPixels(page, turned, await shot(page)) > 2000);
  await button(page, 'Show the whole house').click();
  assert.equal(await differentPixels(page, before, await shot(page)), 0);
  assert.deepEqual(await getHouse(page), house);
});

let tower = house;
for (let i = 2; i < 8; i++) tower = duplicateFloor(addFloor(tower), i);
appTest('touch inspection of a tower combines both options and resets on isolation and Flat', {
  house: tower, viewport: { width: 375, height: 812 }, touch: true, reducedMotion: true,
}, async (page) => {
  const view = button(page, 'View');
  const explode = page.getByLabel('Explode');
  const cut = page.getByLabel('Cutaway');
  await button(page, '3D').tap();
  await button(page, 'Close message').tap();
  const scale = () => page.evaluate(() => window.houseBuilder.view.pixelsPerFoot);
  const normal = await scale();
  await view.tap();
  await cut.tap();
  await explode.tap();
  assert.ok(await scale() < normal);
  const first = await scale();
  await page.getByRole('slider', { name: 'Floor separation' }).press('End');
  assert.ok(await scale() < first);
  await button(page, 'Zoom in').tap();
  await button(page, 'Show the whole house').tap();
  await button(page, 'All floors').tap();
  await menuItem(page, 'Floor 5').tap();
  await view.tap();
  assert.equal(await explode.isChecked(), false);
  assert.equal(await cut.isChecked(), true);
  await explode.tap();
  await button(page, 'All floors').waitFor();
  await button(page, 'Flat').tap();
  assert.equal(await view.isVisible(), false);
  await button(page, '3D').tap();
  await view.tap();
  assert.equal(await explode.isChecked(), false);
  assert.equal(await cut.isChecked(), false);
  assert.equal(await scale(), normal);
  assert.deepEqual(await getHouse(page), tower);
});

appTest('inspection controls stay reachable on small screens and collapse after removing a floor', {
  house, reducedMotion: true, viewport: { width: 320, height: 568 },
}, async (page) => {
  await setLift(page, 1);
  await button(page, 'Close message').click();
  await button(page, 'View').click();
  await page.getByLabel('Explode').check();
  for (const [width, height] of [[320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    const blocked = await page.locator('button:visible, input:visible').evaluateAll((controls) =>
      controls.filter((control) => {
        const r = control.getBoundingClientRect();
        return r.right > innerWidth || r.bottom > innerHeight ||
          !control.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }).map((control) => control.outerHTML));
    assert.deepEqual(blocked, []);
  }
  await commit(page, { ...house, floors: house.floors.slice(0, 1) });
  assert.equal(await page.getByLabel('Explode').isVisible(), false);
  assert.equal(await page.getByLabel('Floor separation').isVisible(), false);
  await page.keyboard.press('Escape');
  await button(page, 'Undo').click();
  await button(page, 'View').click();
  assert.equal(await page.getByLabel('Explode').isChecked(), false);
});
