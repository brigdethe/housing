import assert from 'node:assert/strict';
import { addFloor, addRoom } from '../../src/edits.js';
import { createHouse } from '../../src/house.js';
import { roofSections, setRoofSection } from '../../src/model/roof.js';
import { p } from '../model-helpers.js';
import { appTest, button, commit, getHouse, setLift, settle } from './helpers.js';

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

const room = addRoom(createHouse(), 0, p(0, 0), p(90, 90));
for (const bare of [room, addRoom(addFloor(room), 1, p(0, 0), p(90, 90))]) {
  appTest(`a steep roof follows Fit but preserves manual framing in a ${bare.floors.length}-level house`, {
    house: bare, reducedMotion: true,
  }, async (page) => {
    const framing = () => page.evaluate(() => {
      const { view } = window.houseBuilder;
      return [view.planToScreen({ x: 0, z: 0 }), view.pixelsPerFoot];
    });
    const history = async (name) => {
      await button(page, name).press('Enter');
      await settle(page);
    };
    await setLift(page, 1);
    const before = await framing();
    await commit(page, setRoofSection(bare, roofSections(bare)[0].key, 'gable', 12));
    const roofed = await framing();
    await page.evaluate(() => window.houseBuilder.view.fit());
    assert.deepEqual(roofed, await framing(), 'the ridge already fits');
    assert.notDeepEqual(roofed, before);
    await history('Undo');
    assert.deepEqual(await framing(), before);
    await history('Redo');
    assert.deepEqual(await framing(), roofed);

    await page.evaluate(() => {
      const { view } = window.houseBuilder;
      view.zoomAt(1.5);
      view.panBy(35, 20);
    });
    const manual = await framing();
    await history('Undo');
    assert.deepEqual(await framing(), manual);
    await history('Redo');
    assert.deepEqual(await framing(), manual);
  });
}
