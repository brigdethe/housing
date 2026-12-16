import assert from 'node:assert/strict';
import { addStairs, copyOutsideWalls, setRoof } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import { appTest, button, getHouse, menuItem, settle, toScreen, waitForLift } from './helpers.js';

const p = (x, z) => ({ x, z });
const focused = (page) => page.evaluate(() => {
  const { activeElement } = document;
  return activeElement.querySelector('.menu-label')?.textContent ?? activeElement.textContent;
});
const menu = (page, name) => page.getByRole('menu', { name });
const selection = (page) => page.evaluate(() => window.houseBuilder.selection);

appTest('the File menu works from the keyboard alone', {}, async (page) => {
  const file = button(page, 'File');
  assert.equal(await file.getAttribute('aria-haspopup'), 'menu');
  for (const key of ['Enter', 'Space', 'ArrowDown']) {
    await file.focus();
    await page.keyboard.press(key);
    assert.equal(await file.getAttribute('aria-expanded'), 'true', key);
    assert.equal(await focused(page), 'New');
    await page.keyboard.press('Escape');
    assert.equal(await menu(page, 'File').isVisible(), false);
    assert.equal(await file.getAttribute('aria-expanded'), 'false');
    assert.equal(await focused(page), 'File');
  }
  await page.keyboard.press('Enter');
  const seen = [await focused(page)];
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press('ArrowDown');
    seen.push(await focused(page));
  }
  assert.deepEqual(seen, ['New', 'Open', 'Save a copy', 'Open an example', 'New'], 'it goes round');
  for (const [key, name] of [['ArrowUp', 'Open an example'], ['Home', 'New'], ['End', 'Open an example']]) {
    await page.keyboard.press(key);
    assert.equal(await focused(page), name, key);
  }
  const note = await menuItem(page, 'Save a copy').evaluate((item) => document.getElementById(item.getAttribute('aria-describedby')).textContent);
  assert.equal(note, 'Your house is also saved in this browser. Clearing browser data deletes it.');
  // Tab leaves the menu.
  await page.keyboard.press('Shift+Tab');
  assert.equal(await menu(page, 'File').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BUTTON');

  await file.focus();
  for (const key of ['Enter', 'ArrowDown', 'ArrowDown']) await page.keyboard.press(key);
  const download = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  await download;
  assert.equal(await focused(page), 'File');
});

appTest('the Roof menu starts at the chosen roof', { house: setRoof(exampleHouse(), 'hip'), reducedMotion: true }, async (page) => {
  await button(page, '3D').click();
  await waitForLift(page, 1);
  await button(page, 'Roof').focus();
  await page.keyboard.press('Enter');
  assert.equal(await focused(page), 'Hip');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.equal((await getHouse(page)).roof, 'none');
  assert.equal(await focused(page), 'Roof');
});

appTest('an open menu keeps the keyboard and the first click to itself', { house: addStairs(exampleHouse(), p(10, 12)) }, async (page) => {
  await button(page, 'Select').click();
  const at = await toScreen(page, p(10, 12));
  await page.mouse.click(at.x, at.y);
  const part = await selection(page);
  assert.equal(part.kind, 'stairs');
  const before = await getHouse(page);

  await button(page, 'File').click();
  for (const keys of ['Delete', 'Backspace', 'Control+z']) await page.keyboard.press(keys);
  await page.keyboard.press('Escape');
  assert.deepEqual(await getHouse(page), before);
  assert.deepEqual(await selection(page), part, 'Escape only closed the menu');

  // A click on the canvas closes the menu and does nothing else.
  await button(page, 'File').click();
  const empty = await toScreen(page, p(-3, 18));
  await page.mouse.click(empty.x, empty.y);
  assert.equal(await menu(page, 'File').isVisible(), false);
  assert.equal(await focused(page), 'File', 'the focus goes back');
  assert.deepEqual(await selection(page), part);
  await page.mouse.click(empty.x, empty.y);
  assert.equal(await selection(page), null, 'the next click works again');

  // Another button works at once, and the File button closes its own menu.
  await button(page, 'File').click();
  await button(page, 'Wall').click();
  assert.equal(await menu(page, 'File').isVisible(), false);
  assert.equal(await button(page, 'Wall').getAttribute('aria-pressed'), 'true');
  await button(page, 'File').click();
  await button(page, 'File').click();
  assert.equal(await menu(page, 'File').isVisible(), false);
});

appTest('an open Roof menu closes when the house is lowered', { reducedMotion: true }, async (page) => {
  await button(page, '3D').click();
  await waitForLift(page, 1);
  await button(page, 'Roof').click();
  await page.evaluate(() => window.houseBuilder.view.setLift(0));
  assert.equal(await menu(page, 'Roof').isVisible(), false);
  assert.equal(await focused(page), 'Flat');
});

// Every control that shows is named, large enough, whole, on the screen and clear of the others.
async function checkControls(page, label) {
  await settle(page);
  const { width, height } = page.viewportSize();
  const boxes = await page.locator('button:visible, input[type="range"]:visible').evaluateAll((all) => all.map((one) => {
    const { left, right, top, bottom } = one.getBoundingClientRect();
    return {
      name: one.getAttribute('aria-label') ?? one.textContent, left, right, top, bottom,
      isWhole: one.scrollWidth <= one.clientWidth && one.scrollHeight <= one.clientHeight,
      isReachable: one.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)),
    };
  }));
  boxes.forEach((a, i) => {
    const what = `${label}: ${a.name}`;
    assert.ok(a.name, what);
    assert.ok(a.right - a.left >= 44 && a.bottom - a.top >= 44, `${what} is large enough`);
    assert.ok(a.left >= 0 && a.right <= width && a.top >= 0 && a.bottom <= height && a.isWhole, `${what} is not cut off`);
    assert.ok(a.isReachable, `${what} can be pressed`);
    for (const b of boxes.slice(i + 1)) {
      assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${what} and ${b.name} overlap`);
    }
  });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, label);
  return boxes.map(({ name }) => name);
}

for (const [width, height] of [[375, 812], [720, 900], [768, 1024], [812, 375], [820, 1180], [1000, 700], [1024, 768], [1280, 800]]) {
  appTest(`every control can be reached on a screen ${width} wide, flat and lifted`, {
    house: exampleHouse(), viewport: { width, height }, reducedMotion: true,
  }, async (page) => {
    const flat = await checkControls(page, 'flat');
    for (const name of ['Undo', 'Redo', 'Floor 1', '+ Add floor', 'File']) assert.ok(flat.includes(name), name);
    assert.ok(!flat.includes('All floors') && !flat.includes('Roof'));
    const places = () => page.evaluate(() => [...document.querySelectorAll('.toolbar button')]
      .filter((one) => ['Undo', '+ Add floor', 'File', 'Wall'].includes(one.getAttribute('aria-label') ?? one.textContent))
      .map((one) => one.getBoundingClientRect().x));
    const before = await places();
    await button(page, 'Floor 1').click();
    await menuItem(page, 'Floor 2').click();
    assert.ok((await checkControls(page, 'Floor 2')).includes('Copy outside walls'));
    await button(page, 'Copy outside walls').click();
    await button(page, '3D').click();
    await waitForLift(page, 1);
    const lifted = await checkControls(page, 'lifted');
    for (const name of ['All floors', '+ Add floor', 'Roof', 'File']) assert.ok(lifted.includes(name), name);
    assert.deepEqual(await places(), before, 'lifting moves no button');

    for (const name of ['File', 'Roof']) {
      await button(page, name).click();
      const panel = await page.locator('.menu-panel:visible').boundingBox();
      assert.ok(panel.x >= 0 && panel.x + panel.width <= width && panel.y + panel.height <= height, `the ${name} menu is on screen`);
      for (const item of await page.locator('[role^="menuitem"]:visible').all()) assert.ok((await item.boundingBox()).height >= 44);
      await page.keyboard.press('Escape');
    }
  });
}

appTest('a menu fits a low window by scrolling', { house: copyOutsideWalls(exampleHouse()), viewport: { width: 900, height: 280 } }, async (page) => {
  await button(page, 'File').click();
  await page.keyboard.press('End');
  const item = await menuItem(page, 'Open an example').boundingBox();
  assert.ok(item.y >= 0 && item.y + item.height <= 280);
});
