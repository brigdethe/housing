import assert from 'node:assert/strict';
import { addFloor, addRoom } from '../../src/edits.js';
import { createHouse } from '../../src/house.js';
import { p } from '../model-helpers.js';
import { appTest, button, getHouse, setLift, settle } from './helpers.js';

const house = addRoom(addRoom(addFloor(createHouse()), 0, p(0, 0), p(36, 24)), 1, p(0, 0), p(20, 24));
for (const touch of [false, true]) {
  appTest('roof sections on ' + (touch ? 'touch' : 'desktop'), {
    house, touch, reducedMotion: true, viewport: touch ? { width: 375, height: 812 } : undefined,
  }, async (page) => {
    const press = (name) => touch ? button(page, name).tap() : button(page, name).press('Enter');
    await setLift(page, 1);
    await press('Close message');
    await press('View');
    await page.getByLabel('Cutaway').check();
    await press('Roof sections');
    assert.equal(await page.getByLabel('Cutaway').isChecked(), false);
    const section = page.getByLabel('Roof section', { exact: true });
    const style = page.getByLabel('Section style');
    await style.selectOption('hip');
    await page.getByLabel('Roof pitch').press('End');
    await settle(page);
    assert.equal((await getHouse(page)).roofSections[0].pitch, 12);
    await section.selectOption({ index: 1 });
    assert.equal(await style.locator('option[value=hip]').isDisabled(), true);
    await style.selectOption('flat');
    await press('Done');
    await page.keyboard.press('Escape');
    const mixed = await getHouse(page);
    assert.equal(mixed.roofSections.length, 2);
    await press('Undo');
    assert.equal((await getHouse(page)).roofSections.length, 1);
    await press('Redo');
    await page.reload();
    await page.waitForFunction(() => window.houseBuilder?.house.roofSections);
    assert.deepEqual(await getHouse(page), mixed);
  });
}
