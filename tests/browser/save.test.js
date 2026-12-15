import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHouse } from '../../src/house.js';
import { addStairs, addWall, copyOutsideWalls, setRoof } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import { serializeHouse } from '../../src/storage.js';
import { appTest, button, commit, dragPlan, getHouse, menuItem, settle, toScreen, waitForLift } from './helpers.js';

const KEY = 'house-builder:current';
const EMPTY = { house: null };
const BAD_FILE = "This file isn't a house this page can open.";
const DAMAGED = "Your last house couldn't be loaded, so this is a new one.";
const NOT_SAVING = "This browser isn't saving your house. Use Save a copy to keep it.";
const OTHER_TAB = 'Another tab changed this house, so it changed here too. Undo goes back to what you had.';
const p = (x, z) => ({ x, z });
const choose = (page, name) => button(page, name).click();
const saved = (page) => page.evaluate((key) => localStorage.getItem(key), KEY);
const notice = (page, text) => page.getByRole('status').getByText(text, { exact: true });
const question = (page) => page.getByRole('dialog', { name: 'Replace the current house?' });
const fileOf = (house, name = 'house.house.json') => ({
  name, mimeType: 'application/json', buffer: Buffer.from(typeof house === 'string' ? house : serializeHouse(house)),
});
const fullHouse = () => setRoof(addStairs(copyOutsideWalls(exampleHouse()), p(10, 12)), 'hip');

async function chooseFromFile(page, name) {
  await choose(page, 'File');
  await menuItem(page, name).click();
}
async function openFile(page, file) {
  const chooser = page.waitForEvent('filechooser');
  await chooseFromFile(page, 'Open');
  await (await chooser).setFiles(file);
}
async function agree(page) {
  await question(page).getByRole('button', { name: 'Replace' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
}
async function reload(page) {
  await page.reload();
  await page.waitForFunction(() => window.houseBuilder?.view);
}
async function isFreshStart(page) {
  assert.equal(await button(page, 'Undo').isEnabled(), false, 'undo starts over');
  assert.equal(await page.locator('.floors .menu-button').textContent(), 'Floor 1');
}

appTest('a drawing survives a reload, and Save a copy, New and Open bring it back', EMPTY, async (page) => {
  await dragPlan(page, p(-8, 0), p(8, 0));
  await dragPlan(page, p(8, 0), p(8, 9));
  const house = await getHouse(page);
  await reload(page);
  assert.deepEqual(await getHouse(page), house);

  await commit(page, fullHouse());
  const download = page.waitForEvent('download');
  await chooseFromFile(page, 'Save a copy');
  const file = await download;
  assert.equal(file.suggestedFilename(), 'house.house.json');
  const text = await readFile(await file.path(), 'utf8');
  assert.equal(text, serializeHouse(fullHouse()));

  await choose(page, 'Floor 1');
  await menuItem(page, 'Floor 2').click();
  await chooseFromFile(page, 'New');
  await agree(page);
  assert.deepEqual(await getHouse(page), createHouse());
  assert.equal(await saved(page), serializeHouse(createHouse()));
  await isFreshStart(page);
  assert.equal(await page.getByText('Drag to draw a wall').isVisible(), true);

  // The same file can be chosen again straight away.
  for (let i = 0; i < 2; i += 1) {
    await openFile(page, fileOf(text));
    if (i > 0) await agree(page);
    await page.waitForFunction(() => window.houseBuilder.house.stairs.length === 1 && !document.querySelector('dialog'));
    assert.deepEqual(await getHouse(page), fullHouse());
    assert.equal(await saved(page), serializeHouse(fullHouse()));
    await isFreshStart(page);
    const canvas = await page.locator('canvas').boundingBox();
    for (const corner of [p(0, 0), p(36, 24)]) {
      const { x, y } = await toScreen(page, corner);
      assert.ok(x > canvas.x && x < canvas.x + canvas.width && y > canvas.y && y < canvas.y + canvas.height, 'it fits the view');
    }
    await dragPlan(page, p(5, 5), p(15, 5));
    assert.equal(await button(page, 'Undo').isEnabled(), true);
  }
});

appTest('New in 3D goes back to the flat canvas', { reducedMotion: true }, async (page) => {
  await choose(page, '3D');
  await waitForLift(page, 1);
  await chooseFromFile(page, 'New');
  await agree(page);
  await waitForLift(page, 0);
  assert.equal(await page.getByText('Drag to draw a wall').isVisible(), true);
});

appTest('a file that is not a house says so and changes nothing', {}, async (page) => {
  await commit(page, addWall(exampleHouse(), 0, p(5, 5), p(15, 5)));
  const before = await getHouse(page);
  const stored = await saved(page);
  const bad = {
    damaged: '{oops', 'another kind': '[1, 2]', 'another version': '{"version":2}', empty: '', markup: '<img src=x>',
  };
  for (const [name, text] of Object.entries(bad)) {
    await openFile(page, fileOf(text, `<img src=x>${name}.json`));
    await notice(page, BAD_FILE).waitFor();
    assert.equal(await page.locator('.notice').count(), 1, name);
    assert.equal(await question(page).count(), 0, 'it is checked before asking');
    await choose(page, 'Close message');
  }
  assert.deepEqual(await getHouse(page), before);
  assert.equal(await saved(page), stored);
  assert.equal(await button(page, 'Undo').isEnabled(), true);
  assert.equal(await page.locator('img').count(), 0);
});

appTest('a very large file is refused without reading it', {
  ...EMPTY,
  setup: (page) => page.addInitScript(() => {
    window.filesRead = 0;
    const { text } = Blob.prototype;
    Blob.prototype.text = function count() { window.filesRead += 1; return text.call(this); };
  }),
}, async (page) => {
  await openFile(page, fileOf(' '.repeat(6 * 1024 * 1024)));
  await notice(page, BAD_FILE).waitFor();
  assert.equal(await page.evaluate(() => window.filesRead), 0);
  await openFile(page, fileOf(exampleHouse()));
  await page.waitForFunction(() => window.houseBuilder.house.floors[0].walls.length > 0);
  assert.equal(await page.evaluate(() => window.filesRead), 1);
  assert.equal(await notice(page, BAD_FILE).count(), 0, 'a good file clears the message');
});

appTest('New, Open and the example ask first, and Cancel or Escape keeps everything', {}, async (page) => {
  await commit(page, addWall(exampleHouse(), 1, p(5, 5), p(15, 5)));
  await choose(page, 'Floor 1');
  await menuItem(page, 'Floor 2').click();
  const before = await getHouse(page);
  const asks = {
    New: () => chooseFromFile(page, 'New'),
    Open: () => openFile(page, fileOf(createHouse())),
    'Open an example': () => chooseFromFile(page, 'Open an example'),
  };
  const focused = () => page.evaluate(() => document.activeElement.textContent);
  for (const [name, ask] of Object.entries(asks)) {
    for (const cancel of [() => page.keyboard.press('Enter'), () => page.keyboard.press('Escape'), () => choose(page, 'Cancel')]) {
      await ask();
      await question(page).waitFor();
      assert.equal(await focused(), 'Cancel', name);
      // Nothing behind the question can be reached.
      for (const keys of ['Control+z', 'Delete']) await page.keyboard.press(keys);
      assert.deepEqual(await getHouse(page), before);
      await cancel();
      await page.locator('dialog').waitFor({ state: 'detached' });
      assert.deepEqual(await getHouse(page), before, name);
      assert.equal(await saved(page), serializeHouse(before));
      assert.equal(await button(page, 'Undo').isEnabled(), true);
      assert.equal(await page.locator('.floors .menu-button').textContent(), 'Floor 2');
      assert.equal(await focused(), 'File', 'the focus goes back');
    }
  }
  await chooseFromFile(page, 'Open an example');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.deepEqual(await getHouse(page), exampleHouse());
  await isFreshStart(page);
});

appTest('an empty canvas is replaced without a question', EMPTY, async (page) => {
  await chooseFromFile(page, 'New');
  assert.equal(await question(page).count(), 0);
  await chooseFromFile(page, 'Open an example');
  assert.equal(await question(page).count(), 0);
  assert.deepEqual(await getHouse(page), exampleHouse());
  // Like the button on the canvas, it is a step that can be undone.
  await choose(page, 'Undo');
  assert.deepEqual(await getHouse(page), createHouse());
});

// 11 KB that once took 10 seconds to draw.
const crossingWalls = () => serializeHouse({
  ...createHouse(), nextId: 500,
  floors: [{
    walls: Array.from({ length: 200 }, (_, i) => {
      const at = Math.floor(i / 2) * 4;
      return { id: `w${i + 1}`, a: i % 2 ? p(at, 0) : p(0, at), b: i % 2 ? p(at, 400) : p(400, at) };
    }),
    openings: [],
  }, { walls: [], openings: [] }],
});

appTest('a file with crossing walls is refused quickly and the house stays', {}, async (page) => {
  await commit(page, addWall(exampleHouse(), 0, p(5, 5), p(15, 5)));
  const [before, stored] = [await getHouse(page), await saved(page)];
  const start = Date.now();
  await openFile(page, fileOf(crossingWalls()));
  await notice(page, BAD_FILE).waitFor();
  assert.ok(Date.now() - start < 2000, `${Date.now() - start} ms`);
  assert.equal(await question(page).count(), 0);
  assert.deepEqual(await getHouse(page), before);
  assert.equal(await saved(page), stored);
  assert.equal(await button(page, 'Undo').isEnabled(), true);
});

// Puts text in the storage before the page first loads.
const startWith = (text) => ({
  house: null,
  setup: (page) => page.addInitScript(([key, value]) => {
    if (!sessionStorage.getItem('started')) localStorage.setItem(key, value);
    sessionStorage.setItem('started', 'yes');
  }, [KEY, text]),
});

appTest('damaged autosave text gives a message and a blank canvas, and stays until the first edit', startWith('{oops'), async (page) => {
  await notice(page, DAMAGED).waitFor();
  assert.deepEqual(await getHouse(page), createHouse());
  await choose(page, 'Close message');
  assert.equal(await notice(page, DAMAGED).count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Wall', 'the focus moves to the tool');
  assert.equal(await saved(page), '{oops');
  await dragPlan(page, p(0, 0), p(9, 0));
  assert.equal(await saved(page), serializeHouse(await getHouse(page)));
});

appTest('a saved house with crossing walls is damaged, and from another tab it is ignored', startWith(crossingWalls()), async (page) => {
  await notice(page, DAMAGED).waitFor();
  assert.deepEqual(await getHouse(page), createHouse());
  assert.equal(await saved(page), crossingWalls());
  await dragPlan(page, p(0, 0), p(9, 0));
  const house = await getHouse(page);
  const other = await page.context().newPage();
  await other.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await other.goto(page.url());
  await other.evaluate(([key, text]) => localStorage.setItem(key, text), [KEY, crossingWalls()]);
  await page.waitForTimeout(300);
  assert.deepEqual(await getHouse(page), house);
});

appTest('New after undoing everything keeps Redo, saves nothing and starts at Floor 1', { ...EMPTY, reducedMotion: true }, async (page) => {
  const start = await toScreen(page, p(0, 0));
  await dragPlan(page, p(-8, 0), p(8, 0));
  const house = await getHouse(page);
  await choose(page, 'Undo');
  await page.evaluate(() => { window.houseBuilder.view.zoomAt(2); window.houseBuilder.view.panBy(90, 40); });
  await countSaves(page);
  await choose(page, '3D');
  await waitForLift(page, 1);
  await chooseFromFile(page, 'New');
  await waitForLift(page, 0);
  assert.equal(await question(page).count(), 0);
  assert.deepEqual(await savesOf(page), [0]);
  assert.equal(await page.locator('.floors .menu-button').textContent(), 'Floor 1');
  assert.deepEqual(await toScreen(page, p(0, 0)), start);
  await choose(page, 'Redo');
  assert.deepEqual(await getHouse(page), house);

  // Erased instead, it can still be undone.
  await commit(page, createHouse());
  await chooseFromFile(page, 'New');
  await choose(page, 'Undo');
  assert.deepEqual(await getHouse(page), house);
});

appTest('New after a damaged autosave leaves the stored text alone', startWith('{oops'), async (page) => {
  await notice(page, DAMAGED).waitFor();
  await chooseFromFile(page, 'New');
  await settle(page);
  assert.equal(await saved(page), '{oops');
});

const undrawable = () => addWall(createHouse(), 0, p(0, 0), p(77, 0));
appTest('a saved house that cannot be drawn is treated as damaged', {
  house: null,
  setup: async (page) => {
    await startWith(serializeHouse(undrawable())).setup(page);
    // No house is known to fail, so the builder is made to.
    await page.route('**/src/model/building.js*', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/export function buildHouse\(house.*\{\r?\n/, (line) =>
        `${line}  if (house.floors[0].walls.some((wall) => wall.b.x === 77)) throw new Error('cannot be drawn');\n`);
      assert.match(body, /cannot be drawn/);
      await route.fulfill({ response, body });
    });
  },
}, async (page) => {
  const text = serializeHouse(undrawable());
  await notice(page, DAMAGED).waitFor();
  assert.deepEqual(await getHouse(page), createHouse());
  assert.equal(await saved(page), text);
  await openFile(page, fileOf(text));
  await notice(page, BAD_FILE).waitFor();
  await dragPlan(page, p(0, 0), p(9, 0));
  assert.equal(await saved(page), serializeHouse(await getHouse(page)));
  // Saving comes before drawing.
  await page.evaluate((next) => { try { window.houseBuilder.commit(next); } catch { /* as expected */ } }, undrawable());
  assert.equal(await saved(page), text);
});

const blockStorage = {
  'throws when used': () => {
    for (const name of ['getItem', 'setItem']) Storage.prototype[name] = () => { throw new DOMException('blocked', 'SecurityError'); };
  },
  'cannot be reached': () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
  },
};
for (const [name, block] of Object.entries(blockStorage)) {
  appTest(`when storage ${name}, drawing works and a notice appears`, { house: null, setup: (page) => page.addInitScript(block) }, async (page) => {
    await settle(page);
    assert.equal(await page.locator('.notice').count(), 0, 'there is nothing to lose yet');
    await dragPlan(page, p(0, 0), p(9, 0));
    assert.equal((await getHouse(page)).floors[0].walls.length, 1);
    assert.equal(await notice(page, NOT_SAVING).isVisible(), true);
  });
}

// Makes saving fail, or work again.
const failSaving = (page, isFailing) => page.evaluate((failing) => {
  window.realSetItem ??= Storage.prototype.setItem;
  Storage.prototype.setItem = failing ? () => { throw new DOMException('full', 'QuotaExceededError'); } : window.realSetItem;
}, isFailing);

appTest('the notice about saving shows once until saving works again', EMPTY, async (page) => {
  const message = notice(page, NOT_SAVING);
  const draw = (z) => dragPlan(page, p(-9, z), p(9, z));
  await draw(-3);
  await failSaving(page, true);
  await draw(-2);
  assert.equal(await message.count(), 1);
  await draw(-1);
  assert.equal(await message.count(), 1);
  await failSaving(page, false);
  await draw(0);
  assert.equal(await message.count(), 0, 'it goes when saving works');
  assert.equal(await saved(page), serializeHouse(await getHouse(page)));

  await failSaving(page, true);
  await draw(1);
  await choose(page, 'Close message');
  await draw(2);
  assert.equal(await message.count(), 0, 'closed, it stays away');
  await failSaving(page, false);
  await draw(3);
  await failSaving(page, true);
  await page.keyboard.press('Control+z');
  assert.equal(await message.count(), 1, 'a new failure shows again');
});

appTest('leaving a house that is not saved asks first, and tries once more', EMPTY, async (page) => {
  const leave = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  await dragPlan(page, p(-9, 0), p(9, 0));
  assert.equal(await leave(), false);
  await failSaving(page, true);
  await dragPlan(page, p(-9, 2), p(9, 2));
  assert.equal(await leave(), true);
  const download = page.waitForEvent('download');
  await chooseFromFile(page, 'Save a copy');
  await download;
  // The page can't see whether the download finished.
  assert.equal(await leave(), true, 'a copy may not have been kept');
  await failSaving(page, false);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal(await saved(page), serializeHouse(await getHouse(page)));
  assert.equal(await leave(), false);
});

appTest('closing the page right after an edit keeps it', EMPTY, async (page) => {
  const url = page.url();
  await dragPlan(page, p(0, 0), p(9, 0));
  const house = await getHouse(page);
  const next = await page.context().newPage();
  await page.close();
  await next.goto(url);
  await next.waitForFunction(() => window.houseBuilder?.view);
  assert.deepEqual(await getHouse(next), house);
});

for (const [width, height] of [[812, 375], [1280, 420], [375, 667]]) {
  appTest(`many notices leave the slider free and scroll on a screen of ${width} x ${height}`, {
    ...startWith('{oops'), viewport: { width, height }, touch: width < 1000,
  }, async (page) => {
    await notice(page, DAMAGED).waitFor();
    await openFile(page, fileOf('{oops'));
    await notice(page, BAD_FILE).waitFor();
    await failSaving(page, true);
    await commit(page, exampleHouse());
    await notice(page, NOT_SAVING).waitFor();
    await page.evaluate(([key, text]) => {
      window.realSetItem.call(localStorage, key, text);
      window.dispatchEvent(new Event('pageshow'));
    }, [KEY, serializeHouse(addWall(exampleHouse(), 0, p(5, 5), p(15, 5)))]);
    await notice(page, OTHER_TAB).waitFor();
    assert.equal(await page.locator('.notice').count(), 4);

    const list = await page.locator('.notice-list').boundingBox();
    for (const selector of ['.lift', '.zoom']) {
      const box = await page.locator(selector).boundingBox();
      const isApart = list.y + list.height <= box.y || list.x + list.width <= box.x || box.x + box.width <= list.x;
      assert.ok(isApart, `clear of ${selector}`);
    }
    // The newest one shows at once, and scrolling reaches the others.
    const isInView = (which) => page.waitForFunction((index) => {
      const area = document.querySelector('.notice-list').getBoundingClientRect();
      const box = [...document.querySelectorAll('.notice')].at(index).getBoundingClientRect();
      return box.top >= area.top && box.bottom <= area.bottom;
    }, which, { timeout: 3000 });
    await isInView(-1);
    const { x, y, height: tall } = await page.locator('.notice').last().boundingBox();
    await page.mouse.move(x + 30, y + tall / 2);
    await page.mouse.wheel(0, -1000);
    await isInView(0);
    await page.mouse.wheel(0, 1000);
    await isInView(-1);
    await page.locator('.notice').last().getByRole('button').click();
    assert.equal(await page.locator('.notice').count(), 3);
    // The slider works beside them.
    const slider = await page.getByRole('slider').boundingBox();
    await page.mouse.click(slider.x + slider.width / 2, slider.y + slider.height / 2);
    const lift = await page.evaluate(() => window.houseBuilder.lift);
    assert.ok(lift > 0.4 && lift < 0.6, `${lift}`);
  });
}

appTest('two notices can both be read, on a phone too, clear of the tools and the slider', {
  ...startWith('{oops'), viewport: { width: 375, height: 812 }, touch: true,
}, async (page) => {
  await notice(page, DAMAGED).waitFor();
  await failSaving(page, true);
  await commit(page, exampleHouse());
  await notice(page, NOT_SAVING).waitFor();
  const boxes = (selector) => page.locator(selector).evaluateAll((all) => all.map((one) => {
    const { left, right, top, bottom } = one.getBoundingClientRect();
    return { name: one.className, left, right, top, bottom, isWhole: one.scrollWidth <= one.clientWidth };
  }));
  const notices = await boxes('.notice');
  assert.equal(notices.length, 2);
  const others = await boxes('.toolbar, .tools, .lift, .zoom');
  for (const one of notices) {
    assert.ok(one.left >= 0 && one.right <= 375 && one.isWhole);
    for (const other of [...others, ...notices].filter((box) => box !== one)) {
      assert.ok(one.right <= other.left || other.right <= one.left || one.bottom <= other.top || other.bottom <= one.top, other.name);
    }
  }
  for (const { left, right, top, bottom } of await boxes('.notice button')) assert.ok(right - left >= 44 && bottom - top >= 44);
});

// Opens the app a second time in the same browser.
async function openTab(page) {
  const tab = await page.context().newPage();
  await tab.goto(page.url());
  await tab.waitForFunction(() => window.houseBuilder?.view);
  return tab;
}
const waitForWalls = (tab, count) =>
  tab.waitForFunction((wanted) => window.houseBuilder.house.floors[0].walls.length === wanted, count, { polling: 50 });
const countSaves = (tab) => tab.evaluate(() => {
  window.saves = 0;
  const { setItem } = Storage.prototype;
  Storage.prototype.setItem = function count(...values) { window.saves += 1; return setItem.apply(this, values); };
});
const savesOf = (...tabs) => Promise.all(tabs.map((tab) => tab.evaluate(() => window.saves)));

appTest('another tab takes over a newer house as one step, without saving it again', EMPTY, async (one) => {
  await dragPlan(one, p(-8, 0), p(8, 0));
  const first = await getHouse(one);
  const two = await openTab(one);
  assert.deepEqual(await getHouse(two), first);
  for (const tab of [one, two]) await countSaves(tab);

  await one.bringToFront();
  await dragPlan(one, p(-8, 5), p(8, 5));
  await waitForWalls(two, 2);
  const second = await getHouse(one);
  assert.deepEqual(await getHouse(two), second);
  assert.equal(await two.getByRole('status').getByText('Another tab changed this house').isVisible(), true);
  assert.deepEqual(await savesOf(one, two), [1, 0]);

  // Undoing it there is an edit like any other.
  await two.bringToFront();
  await choose(two, 'Undo');
  assert.deepEqual(await getHouse(two), first);
  assert.equal(await button(two, 'Undo').isEnabled(), false, 'it was one step');
  await waitForWalls(one, 1);
  await one.waitForTimeout(300);
  assert.deepEqual(await savesOf(one, two), [1, 1], 'nothing bounces');

  // Damaged text and cleared storage are ignored.
  for (const text of ['{oops', null]) {
    await two.evaluate(([key, value]) => (value === null ? localStorage.clear() : localStorage.setItem(key, value)), [KEY, text]);
    await one.waitForTimeout(200);
    assert.deepEqual(await getHouse(one), first);
  }
});

appTest('a house from another tab waits for the end of a drag', EMPTY, async (one) => {
  await dragPlan(one, p(-8, 0), p(8, 0));
  const two = await openTab(one);
  for (const [name, end, newer] of [
    ['cancelled', () => one.keyboard.press('Escape'), addWall(await getHouse(one), 0, p(-8, 4), p(8, 4))],
    ['finished', async () => {}, addWall(addWall(await getHouse(one), 0, p(-8, 4), p(8, 4)), 0, p(-8, 6), p(8, 6))],
  ]) {
    await one.bringToFront();
    const [from, to] = [await toScreen(one, p(-8, -3)), await toScreen(one, p(3, -3))];
    await one.mouse.move(from.x, from.y);
    await one.mouse.down();
    await one.mouse.move(to.x, to.y, { steps: 4 });
    const before = await getHouse(one);
    await two.evaluate((next) => window.houseBuilder.commit(next), newer);
    await one.waitForTimeout(250);
    assert.deepEqual(await getHouse(one), before, 'not while dragging');
    assert.equal(await one.locator('.length:visible').count(), 1, 'the drag goes on');
    await end();
    await one.mouse.up();
    await waitForWalls(one, newer.floors[0].walls.length);
    assert.deepEqual(await getHouse(one), newer, name);
    assert.equal(await saved(one), serializeHouse(newer), 'the newer house is not overwritten');
    await one.waitForTimeout(200);
    assert.deepEqual(await getHouse(two), newer);
  }
  // What was drawn meanwhile is one undo away.
  await choose(one, 'Undo');
  assert.ok((await getHouse(one)).floors[0].walls.some(({ a, b }) => a.z === -3 && b.z === -3 && b.x === 3));
});

// Saves a house the way another tab would, without the news of it reaching this one.
const saveUnseen = (page, house) => page.evaluate(([key, text]) => localStorage.setItem(key, text), [KEY, serializeHouse(house)]);

const REPLACING = {
  New: { run: (page) => chooseFromFile(page, 'New'), after: createHouse() },
  Open: { run: (page) => openFile(page, fileOf(fullHouse())), after: fullHouse() },
  'Open an example': { run: (page) => chooseFromFile(page, 'Open an example'), after: exampleHouse() },
};
for (const [name, { run, after }] of Object.entries(REPLACING)) {
  appTest(`${name} takes away notices about the house it replaces`, startWith('{oops'), async (page) => {
    await notice(page, DAMAGED).waitFor();
    await saveUnseen(page, addWall(createHouse(), 0, p(0, 0), p(9, 0)));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await notice(page, OTHER_TAB).waitFor();
    await openFile(page, fileOf('{oops'));
    await notice(page, BAD_FILE).waitFor();
    await run(page);
    await agree(page);
    assert.deepEqual(await getHouse(page), after);
    assert.equal(await page.locator('.notice').count(), 0);
  });

  appTest(`${name} asks about a newer house from another tab, not the one it knew`, EMPTY, async (page) => {
    const newer = addWall(createHouse(), 0, p(0, 0), p(9, 0));
    await saveUnseen(page, newer);
    await run(page);
    await question(page).waitFor();
    assert.deepEqual(await getHouse(page), newer, 'it shows behind the question');
    assert.equal(await question(page).getByText('Another tab has just changed this house.').count(), 1);
    await choose(page, 'Cancel');
    assert.deepEqual(await getHouse(page), newer);
    assert.equal(await saved(page), serializeHouse(newer));
    // That is no news any more.
    await run(page);
    await question(page).waitFor();
    assert.equal(await question(page).getByText('Another tab').count(), 0);
  });

  appTest(`${name} asks again when another tab changes the house meanwhile`, {}, async (page) => {
    await commit(page, exampleHouse());
    const two = await openTab(page);
    await page.bringToFront();
    const changes = {
      'in view': (house) => two.evaluate((next) => window.houseBuilder.commit(next), house),
      unseen: (house) => saveUnseen(page, house),
    };
    let z = 2;
    for (const [how, change] of Object.entries(changes)) {
      await run(page);
      await question(page).waitFor();
      z += 2;
      const newer = addWall(await getHouse(page), 0, p(2, z), p(12, z));
      await change(newer);
      if (how === 'in view') await page.waitForFunction((text) => JSON.stringify(window.houseBuilder.house) === text, serializeHouse(newer));
      await question(page).getByRole('button', { name: 'Replace' }).click();
      await question(page).getByText('Another tab has just changed this house.').waitFor();
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel');
      assert.deepEqual(await getHouse(page), newer, how);
      assert.equal(await saved(page), serializeHouse(newer), how);
      await choose(page, 'Cancel');
      await page.locator('dialog').waitFor({ state: 'detached' });
      assert.deepEqual(await getHouse(page), newer, how);
    }
    await run(page);
    await agree(page);
    assert.deepEqual(await getHouse(page), after);
    assert.equal(await saved(page), serializeHouse(after));
  });
}

appTest('an example opened on an empty canvas takes away the message about a damaged house', startWith('{oops'), async (page) => {
  await notice(page, DAMAGED).waitFor();
  await choose(page, 'Open an example');
  assert.equal(await page.locator('.notice').count(), 0);
  assert.equal(await button(page, 'Undo').isEnabled(), true);
});

appTest('replacing a house keeps the notice that the browser is not saving', EMPTY, async (page) => {
  await failSaving(page, true);
  await dragPlan(page, p(0, 0), p(9, 0));
  await notice(page, NOT_SAVING).waitFor();
  await chooseFromFile(page, 'New');
  await agree(page);
  assert.equal(await notice(page, NOT_SAVING).count(), 1);
});
