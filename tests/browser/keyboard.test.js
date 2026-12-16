import assert from 'node:assert/strict';
import { copyOutsideWalls } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import { appTest, button, differentPixels, menuItem, settle, waitForLift } from './helpers.js';

const TOOLS = ['Select', 'Wall', 'Room', 'Door', 'Window', 'Stairs', 'Column', 'Balcony', 'Erase'];
const LIFT = ['Flat', 'Lift into 3D', '3D'];
const ZOOM = ['Zoom in', 'Zoom out', 'Show the whole house'];
const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

const focused = (page) => page.evaluate(() => {
  const one = document.activeElement;
  return one === document.body ? null : one.getAttribute('aria-label')
    ?? (one.getAttribute('aria-labelledby') ? document.getElementById(one.getAttribute('aria-labelledby')).textContent : one.textContent);
});

// The ring round the focused control is drawn, all the way round, and nothing cuts it off.
async function checkRing(page, name) {
  const { x, y, width, height } = await page.evaluate(() => document.activeElement.getBoundingClientRect().toJSON());
  const screen = page.viewportSize();
  const clip = { x: Math.max(0, x - 4), y: Math.max(0, y - 4) };
  Object.assign(clip, { width: Math.min(screen.width, x + width + 4) - clip.x, height: Math.min(screen.height, y + height + 4) - clip.y });
  const withRing = await page.screenshot({ clip });
  await page.evaluate(() => document.activeElement.style.setProperty('outline', 'none', 'important'));
  const without = await page.screenshot({ clip });
  await page.evaluate(() => document.activeElement.style.removeProperty('outline'));
  const changed = await differentPixels(page, withRing, without);
  // Two pixels thick, less the rounded corners.
  assert.ok(changed > (width + height) * 2 * 2 * 0.75, `${name}: a ring of ${changed} pixels round ${width} x ${height}`);
}

// Presses Tab until the focus leaves the page, and gives the names in order.
async function tabThrough(page) {
  await page.evaluate(() => { document.activeElement.blur(); document.body.tabIndex = -1; document.body.focus(); document.body.removeAttribute('tabindex'); });
  const names = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    const name = await focused(page);
    if (name === null || (names.length > 0 && name === names[0])) return names;
    assert.ok(name.trim(), 'it has a name');
    names.push(name);
    await checkRing(page, name);
  }
  assert.fail(`no end: ${names}`);
}

for (const [size, viewport] of Object.entries({ 'a computer': WIDE, 'a phone': PHONE })) {
  appTest(`Tab reaches every control in order, with a visible ring, on ${size}`, { house: null, viewport, reducedMotion: true }, async (page) => {
    assert.deepEqual(await tabThrough(page), [...TOOLS, 'Floor 1', '+ Add floor', 'File', 'Open an example', ...LIFT, ...ZOOM, 'Exact size'], 'empty');

    await button(page, 'Open an example').focus();
    await page.keyboard.press('Enter');
    await button(page, 'Floor 1').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.deepEqual(await tabThrough(page),
      [...TOOLS, 'Undo', 'Floor 2', '+ Add floor', 'File', 'Copy outside walls', 'Duplicate floor', ...LIFT, ...ZOOM, 'Exact size'], 'Floor 2');
    await button(page, 'Copy outside walls').focus();
    await page.keyboard.press('Space');

    await button(page, '3D').focus();
    await page.keyboard.press('Enter');
    await waitForLift(page, 1);
    // The hint about turning goes by itself, which could be halfway through.
    await button(page, 'Close message').focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await tabThrough(page),
      [...TOOLS, 'Undo', 'All floors', '+ Add floor', 'Roof', 'File', ...LIFT, ...ZOOM, 'View'], 'lifted');
  });
}

appTest('Tab reaches the buttons of a selected part and a notice', { viewport: WIDE }, async (page) => {
  await button(page, 'Select').click();
  const { x, y } = await page.evaluate(() => window.houseBuilder.view.planToScreen({ x: 14, z: 24 }));
  await page.mouse.click(x, y);
  await page.getByRole('group', { name: 'Selected door' }).waitFor();
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'File').click();
  await menuItem(page, 'Open').click();
  await (await chooser).setFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await button(page, 'Close message').waitFor();
  assert.deepEqual(await tabThrough(page),
    [...TOOLS, 'Floor 1', '+ Add floor', 'File', 'Close message', ...LIFT, ...ZOOM, 'Multi', 'Copy', 'Mirror', 'Flip', 'Delete']);
});

appTest('with a menu open, keys stay in it, each entry shows its ring, and Tab moves on', {
  house: copyOutsideWalls(exampleHouse()), reducedMotion: true,
}, async (page) => {
  const lists = { File: ['New', 'Open', 'Save a copy', 'Open an example'], Roof: ['Off', 'Flat', 'Gable', 'Hip'] };
  const after = { File: 'Flat', Roof: 'File' };
  await button(page, '3D').click();
  await waitForLift(page, 1);
  await button(page, 'Close message').click();
  for (const [name, entries] of Object.entries(lists)) {
    await button(page, name).focus();
    await page.keyboard.press('Enter');
    await settle(page);
    for (const entry of [...entries, entries[0]]) {
      assert.equal(await focused(page), entry);
      await checkRing(page, entry);
      await page.keyboard.press('ArrowDown');
    }
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.menu-panel:visible').count(), 0);
    assert.equal(await focused(page), after[name]);
  }
});

appTest('with the Replace question open, Tab reaches its two answers and nothing behind it', {}, async (page) => {
  await button(page, 'File').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Replace the current house?' });
  await dialog.waitFor();
  const seen = new Set();
  for (let i = 0; i < 6; i += 1) {
    const name = await focused(page);
    if (name !== null) {
      seen.add(name);
      await checkRing(page, name);
    }
    await page.keyboard.press('Tab');
  }
  assert.deepEqual([...seen], ['Cancel', 'Replace']);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await focused(page), 'File');
});
