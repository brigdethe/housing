import assert from 'node:assert/strict';
import { createHouse } from '../../src/house.js';
import { addWall } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import { findRooms } from '../../src/rooms.js';
import { serializeHouse } from '../../src/storage.js';
import {
  appTest, colourAt, drag, dragPlan, getHouse, getLift, penInput, settle, toScreen, touchInput, waitForLift,
} from './helpers.js';

const KEY = 'house-builder:current';
const EMPTY = { house: null };
const TABLET = { house: null, viewport: { width: 820, height: 1180 }, touch: true };
const SELECTION = [0xb3, 0xd6, 0xf2];
const p = (x, z) => ({ x, z });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const wallsOf = async (page, floor = 0) => (await getHouse(page)).floors[floor].walls.map(({ a, b }) => [a, b]);
const isAvailable = (page, name) => button(page, name).isEnabled();
const saved = (page) => page.evaluate((key) => localStorage.getItem(key), KEY);
const labels = (page) => page.locator('.length:visible').allTextContents();

// Presses at one plan point and moves to another, without letting go.
async function hold(page, from, to) {
  const [start, end] = [await toScreen(page, from), await toScreen(page, to)];
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await settle(page);
}

appTest('a drag draws a wall, which Undo removes and Redo restores', EMPTY, async (page) => {
  assert.equal(await isAvailable(page, 'Undo') || await isAvailable(page, 'Redo'), false);
  assert.equal(await button(page, 'Wall').getAttribute('aria-pressed'), 'true');
  const middle = await toScreen(page, p(0, 0));
  await dragPlan(page, p(0, 0), p(20, 0));
  const wall = [[p(0, 0), p(20, 0)]];
  assert.deepEqual(await wallsOf(page), wall);
  assert.deepEqual(await toScreen(page, p(0, 0)), middle, 'the view stays where it was');
  await button(page, 'Undo').click();
  assert.deepEqual(await wallsOf(page), []);
  assert.deepEqual([await isAvailable(page, 'Undo'), await isAvailable(page, 'Redo')], [false, true]);
  await button(page, 'Redo').click();
  assert.deepEqual(await wallsOf(page), wall);

  for (const [undo, redo] of [['Control+z', 'Control+Shift+z'], ['Meta+z', 'Meta+Shift+z'], ['Control+z', 'Control+y']]) {
    await page.keyboard.press(undo);
    assert.deepEqual(await wallsOf(page), [], undo);
    await page.keyboard.press(redo);
    assert.deepEqual(await wallsOf(page), wall, redo);
  }
});

appTest('four walls make a room', EMPTY, async (page) => {
  const corners = [p(-8, -5), p(8, -5), p(8, 7), p(-8, 7)];
  for (const [i, corner] of corners.entries()) await dragPlan(page, corner, corners[(i + 1) % 4]);
  const { walls } = (await getHouse(page)).floors[0];
  assert.deepEqual(findRooms(walls).map(({ area }) => area), [16 * 12]);
});

appTest('a last wall started 11 px from the corner still closes the room, and the ring says so', EMPTY, async (page) => {
  const corners = [p(-8, -6), p(8, -6), p(8, 6), p(-8, 6)];
  for (const i of [0, 1, 2]) await dragPlan(page, corners[i], corners[i + 1]);
  const [from, to] = [await toScreen(page, corners[3]), await toScreen(page, corners[0])];
  await page.mouse.move(from.x, from.y - 11);
  await settle(page);
  const ring = await page.locator('.landing.is-joined:visible').boundingBox();
  assert.ok(Math.hypot(ring.x + ring.width / 2 - from.x, ring.y + ring.height / 2 - from.y) < 1, 'it lands on the corner');
  await drag(page, { x: from.x, y: from.y - 11 }, to);
  const { walls } = (await getHouse(page)).floors[0];
  assert.deepEqual([walls.length, findRooms(walls).map(({ area }) => area)], [4, [16 * 12]]);
  await button(page, '+ Add floor').click();
  assert.equal(await button(page, 'Copy outside walls').isVisible(), true);
});

appTest('with a finger on a tablet, a last wall started 16 px from the corner still closes the room', TABLET, async (page) => {
  const touch = await touchInput(page);
  const corners = [p(-8, -6), p(8, -6), p(8, 6), p(-8, 6)];
  for (const i of [0, 1, 2, 3]) {
    const [from, to] = [await toScreen(page, corners[i]), await toScreen(page, corners[(i + 1) % 4])];
    if (i === 3) from.y -= 16;
    await touch('touchStart', [from.x, from.y]);
    for (const part of [0.3, 0.6, 1]) await touch('touchMove', [from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part]);
    await touch('touchEnd');
  }
  await settle(page);
  const { walls } = (await getHouse(page)).floors[0];
  assert.deepEqual([walls.length, findRooms(walls).map(({ area }) => area)], [4, [16 * 12]]);
});

appTest('a Room drag draws four walls in one step', EMPTY, async (page) => {
  await button(page, 'Room').click();
  assert.deepEqual(await Promise.all(['Wall', 'Room'].map((name) => button(page, name).getAttribute('aria-pressed'))), ['false', 'true']);
  await dragPlan(page, p(-8, -5), p(8, 7));
  assert.equal((await wallsOf(page)).length, 4);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await wallsOf(page), []);
  assert.equal(await isAvailable(page, 'Undo'), false);
});

appTest('a click, and a drag back to its start, draw nothing', EMPTY, async (page) => {
  for (const tool of ['Wall', 'Room']) {
    await button(page, tool).click();
    const { x, y } = await toScreen(page, p(3, 2));
    await page.mouse.click(x, y);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 90, y + 60, { steps: 4 });
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.up();
    assert.deepEqual(await getHouse(page), createHouse());
    assert.equal(await isAvailable(page, 'Undo'), false);
  }
});

appTest('an interrupted drag draws nothing, and the next one works', EMPTY, async (page) => {
  const interrupts = {
    Escape: () => page.keyboard.press('Escape'),
    Undo: () => page.keyboard.press('Control+z'),
    'another tool': () => page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Room').click()),
    'a blurred window': () => page.evaluate(() => window.dispatchEvent(new Event('blur'))),
    'lost capture': async () => {
      await page.evaluate(() => document.querySelector('canvas').releasePointerCapture(1));
      // Chrome reports it with the next movement.
      const { x, y } = await toScreen(page, p(9, 1));
      await page.mouse.move(x, y);
    },
    'the lift slider': () => page.evaluate(() => { window.houseBuilder.view.setLift(0.4); window.houseBuilder.view.setLift(0); }),
  };
  await dragPlan(page, p(-15, 8), p(-5, 8));
  for (const [name, interrupt] of Object.entries(interrupts)) {
    const before = await getHouse(page);
    await button(page, 'Wall').click();
    await hold(page, p(0, 0), p(9, 0));
    assert.deepEqual(await labels(page), [`9' 0"`], name);
    await interrupt();
    await settle(page);
    assert.deepEqual(await labels(page), [], name);
    const end = await toScreen(page, p(12, 0));
    await page.mouse.move(end.x, end.y, { steps: 3 });
    await page.mouse.up();
    assert.deepEqual(await getHouse(page), before, name);

    await button(page, 'Wall').click();
    await dragPlan(page, p(0, 0), p(9, 0));
    assert.equal((await wallsOf(page)).length, 2, `after ${name}`);
    await button(page, 'Undo').click();
    assert.deepEqual(await getHouse(page), before, 'only one step was made');
  }
});

appTest('fingers: one draws, a second one or a cancelled touch draws nothing', TABLET, async (page) => {
  const touch = await touchInput(page);
  const [from, to] = [await toScreen(page, p(-8, 4)), await toScreen(page, p(8, 4))];
  await touch('touchStart', [from.x, from.y]);
  await touch('touchMove', [to.x, to.y]);
  await settle(page);
  assert.deepEqual(await labels(page), [`16' 0"`]);
  await touch('touchCancel');
  await settle(page);
  assert.deepEqual(await labels(page), []);
  assert.deepEqual(await wallsOf(page), []);

  await touch('touchStart', [from.x, from.y]);
  await touch('touchMove', [to.x, to.y]);
  await touch('touchStart', [to.x, to.y], [to.x - 100, to.y + 200]);
  await touch('touchEnd', [to.x, to.y]);
  await touch('touchMove', [from.x, from.y + 50]);
  await touch('touchEnd');
  assert.deepEqual(await wallsOf(page), []);
  assert.equal(await isAvailable(page, 'Undo'), false);

  const [start, end] = [await toScreen(page, p(-8, 4)), await toScreen(page, p(8, 4))];
  await touch('touchStart', [start.x, start.y]);
  await touch('touchMove', [end.x, end.y]);
  await touch('touchEnd');
  assert.deepEqual(await wallsOf(page), [[p(-8, 4), p(8, 4)]]);
  assert.equal(await page.locator('.landing:visible').count(), 0);
});

appTest('a button can be tapped right after a finger leaves the paper at speed', TABLET, async (page) => {
  const touch = await touchInput(page);
  await touch('touchStart', [300, 600]);
  for (let i = 1; i <= 8; i += 1) await touch('touchMove', [300 + i * 25, 600]);
  await touch('touchEnd');
  await button(page, 'Room').tap();
  assert.equal(await button(page, 'Room').getAttribute('aria-pressed'), 'true');
});

appTest('a pen draws while a palm rests on the screen', TABLET, async (page) => {
  const [touch, pen] = [await touchInput(page), await penInput(page)];
  const [from, to] = [await toScreen(page, p(-8, -4)), await toScreen(page, p(8, -4))];
  await pen('mouseMoved', from.x, from.y);
  await settle(page);
  assert.equal(await page.locator('.landing:visible').count(), 1, 'it shows where the pen will land');
  await touch('touchStart', [600, 900]);
  await touch('touchMove', [610, 930]);
  await pen('mousePressed', from.x, from.y);
  await touch('touchStart', [610, 930], [680, 960]);
  await pen('mouseMoved', to.x, to.y, true);
  await touch('touchMove', [620, 940], [720, 1000]);
  await pen('mouseReleased', to.x, to.y);
  await touch('touchEnd');
  assert.deepEqual(await wallsOf(page), [[p(-8, -4), p(8, -4)]]);
});

appTest('choosing a drawing tool in 3D goes back to flat', { house: exampleHouse() }, async (page) => {
  for (const name of ['Wall', 'Room']) {
    await button(page, '3D').click();
    await waitForLift(page, 1);
    const before = await getHouse(page);
    await drag(page, { x: 600, y: 400 }, { x: 700, y: 430 });
    assert.deepEqual(await getHouse(page), before, 'dragging in 3D draws nothing');
    await button(page, name).click();
    await waitForLift(page, 0);
    assert.equal(await getLift(page), 0);
  }
});

appTest('the preview is a light blue wall of real thickness with its length beside it', EMPTY, async (page) => {
  const start = await toScreen(page, p(-5, 2));
  await page.mouse.move(start.x + 3, start.y + 2);
  await settle(page);
  const centre = async (selector) => {
    const { x, y, width, height } = await page.locator(`${selector}:visible`).first().boundingBox();
    return { x: x + width / 2, y: y + height / 2 };
  };
  const landing = await centre('.landing');
  assert.ok(Math.hypot(landing.x - start.x, landing.y - start.y) < 1, 'before pressing, it shows the snapped point');

  await hold(page, p(-5, 2), p(7.5, 2));
  const scale = await page.evaluate(() => window.houseBuilder.view.pixelsPerFoot);
  for (const aside of [-0.2, 0, 0.2]) {
    assert.deepEqual(await colourAt(page, await toScreen(page, p(1.2, 2 + aside))), SELECTION, `${aside} ft aside`);
  }
  for (const aside of [-0.35, 0.35]) {
    assert.ok((await colourAt(page, await toScreen(page, p(1.2, 2 + aside))))[2] !== SELECTION[2], `${aside} ft aside`);
  }
  assert.deepEqual(await labels(page), [`12' 6"`]);
  const label = await centre('.length');
  const middle = await toScreen(page, p(1.25, 2));
  assert.ok(Math.abs(label.x - middle.x) < 1 && middle.y - label.y > scale / 4 && middle.y - label.y < 50);
  assert.match(await page.locator('.length').first().evaluate((element) => getComputedStyle(element).fontFamily), /^"?IBM Plex Mono/);
  assert.equal(await page.evaluate(() => document.fonts.check('13px "IBM Plex Mono"')), true);
  await page.mouse.up();
  assert.deepEqual(await labels(page), []);
  assert.deepEqual(await colourAt(page, await toScreen(page, p(1.2, 2))), [0x17, 0x17, 0x17]);
});

appTest('lengths stay readable and on the canvas at any zoom', EMPTY, async (page) => {
  await button(page, 'Room').click();
  const canvas = await page.locator('canvas').boundingBox();
  const zoom = (factor) => page.evaluate((by) => window.houseBuilder.view.zoomAt(by), factor).then(() => settle(page));
  for (const [factor, from, to] of [[1, p(-10, -8), p(10, 6)], [0.1, p(-40, -20), p(60, 40)], [100, p(-1.5, 0), p(1, 1.5)]]) {
    await zoom(factor);
    await hold(page, from, to);
    // Zooming with the wheel while dragging makes the room larger than the canvas.
    for (const turn of [0, -100, -100, -100, -100, -100, -100]) {
      await page.mouse.wheel(0, turn);
      await settle(page);
      const boxes = await page.locator('.length:visible').evaluateAll((all) => all.map((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return { left, right, top, bottom, size: parseFloat(getComputedStyle(element).fontSize) };
      }));
      assert.equal(boxes.length, 2, `zoom ${factor}, wheel ${turn}`);
      for (const { left, right, top, bottom, size } of boxes) {
        assert.ok(left >= canvas.x && right <= canvas.x + canvas.width && top >= canvas.y && bottom <= canvas.y + canvas.height);
        assert.ok(size >= 12);
      }
      const [a, b] = boxes;
      assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'the lengths do not overlap');
    }
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await button(page, 'Show the whole house').click();
  }
});

appTest('an empty canvas offers a hint and an example until the first edit', EMPTY, async (page) => {
  const hint = page.getByText('Drag to draw a wall');
  const example = button(page, 'Open an example');
  assert.deepEqual([await hint.isVisible(), await example.isVisible()], [true, true]);

  // The hint can be drawn on.
  const { x, y, width, height } = await hint.boundingBox();
  await drag(page, { x: x + width / 2, y: y + height / 2 }, { x: x + width / 2 + 120, y: y + height / 2 });
  assert.equal((await wallsOf(page)).length, 1);
  assert.deepEqual([await hint.isVisible(), await example.isVisible()], [false, false]);
  await button(page, 'Undo').click();
  assert.equal(await example.isVisible(), true);

  await page.evaluate(() => { window.houseBuilder.view.zoomAt(5); window.houseBuilder.view.panBy(300, 200); });
  await example.click();
  await settle(page);
  assert.deepEqual(await getHouse(page), exampleHouse());
  assert.equal(await example.isVisible(), false);
  const canvas = await page.locator('canvas').boundingBox();
  const corners = await Promise.all([p(0, 0), p(36, 24)].map((corner) => toScreen(page, corner)));
  assert.ok(corners.every((at) => at.x > canvas.x && at.x < canvas.x + canvas.width && at.y > canvas.y && at.y < canvas.y + canvas.height));
  assert.ok(corners[1].y - corners[0].y > canvas.height / 2, 'it fills the view');
  await button(page, 'Undo').click();
  assert.deepEqual(await getHouse(page), createHouse());
  assert.equal(await isAvailable(page, 'Undo'), false);
});

appTest('reloading brings the house back, also after Undo', EMPTY, async (page) => {
  assert.equal(await saved(page), null);
  const reload = async () => {
    await page.reload();
    await page.waitForFunction(() => window.houseBuilder?.view);
  };
  await dragPlan(page, p(-5, 0), p(9, 0));
  await dragPlan(page, p(9, 0), p(9, 8));
  const house = await getHouse(page);
  await reload();
  assert.deepEqual(await getHouse(page), house);
  assert.equal(await isAvailable(page, 'Undo'), false);
  assert.equal(await page.getByText('Drag to draw a wall').isVisible(), false);

  await dragPlan(page, p(9, 8), p(0, 8));
  await page.keyboard.press('Control+z');
  await reload();
  assert.deepEqual(await getHouse(page), house);
});

for (const text of ['{oops', '{"version":2}']) {
  appTest(`a saved house that can't be read (${text}) is kept until the next edit`, {
    house: null,
    setup: (page) => page.addInitScript(([key, value]) => {
      if (!sessionStorage.getItem('started')) localStorage.setItem(key, value);
      sessionStorage.setItem('started', 'yes');
    }, [KEY, text]),
  }, async (page) => {
    assert.deepEqual(await getHouse(page), createHouse());
    await button(page, '3D').click();
    await waitForLift(page, 1);
    await button(page, 'Wall').click();
    await waitForLift(page, 0);
    const { x, y } = await toScreen(page, p(2, 2));
    await page.mouse.click(x, y);
    assert.equal(await saved(page), text);
    await dragPlan(page, p(0, 0), p(9, 0));
    assert.equal(await saved(page), serializeHouse(await getHouse(page)));
  });
}

appTest('keyboard focus stays on a control when the focused one goes', EMPTY, async (page) => {
  const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent);
  await button(page, 'Open an example').focus();
  await page.keyboard.press('Enter');
  assert.equal(await focused(), 'Wall', 'the tool in use');
  await button(page, 'Undo').focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await getHouse(page), createHouse());
  assert.equal(await focused(), 'Redo');
  await page.keyboard.press('Enter');
  assert.deepEqual(await getHouse(page), exampleHouse());
  assert.equal(await focused(), 'Undo');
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
  appTest(`drawing works when storage ${name}`, { house: null, setup: (page) => page.addInitScript(block) }, async (page) => {
    await dragPlan(page, p(0, 0), p(9, 0));
    assert.deepEqual(await wallsOf(page), [[p(0, 0), p(9, 0)]]);
    await button(page, 'Undo').click();
    assert.deepEqual(await wallsOf(page), []);
  });
}

appTest('shortcuts leave typing alone', EMPTY, async (page) => {
  await dragPlan(page, p(0, 0), p(9, 0));
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<input id="name"><textarea id="note"></textarea><div id="rich" contenteditable><b>x</b></div>');
  });
  for (const field of ['#name', '#note', '#rich']) {
    await page.locator(field).focus();
    await page.keyboard.type('zy');
    for (const keys of ['Control+z', 'Control+y', 'Control+Shift+z']) await page.keyboard.press(keys);
    assert.equal((await wallsOf(page)).length, 1, field);
  }
  // The slider is not for typing.
  await page.getByRole('slider').focus();
  await page.keyboard.press('Control+z');
  assert.equal((await wallsOf(page)).length, 0);
});

// 10 x 10 walls, none of them touching.
function manyWalls() {
  let house = createHouse();
  for (let i = 0; i < 100; i += 1) {
    const [x, z] = [(i % 10) * 8 - 40, Math.floor(i / 10) * 5 - 25];
    house = addWall(house, 0, p(x, z), p(x + 6, z));
  }
  return house;
}

appTest('dragging over 100 walls prepares nothing new until it ends, from the first drag', {
  house: manyWalls(),
  setup: (page) => page.addInitScript(() => {
    window.uploads = 0;
    // Both make the first frame that needs them late.
    for (const name of ['bufferData', 'linkProgram']) {
      const original = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function count(...values) {
        window.uploads += 1;
        return original.apply(this, values);
      };
    }
  }),
}, async (page) => {
  const before = await page.evaluate(() => window.uploads);
  await hold(page, p(-38, 2), p(0, 2));
  const end = await toScreen(page, p(30, 20));
  await page.mouse.move(end.x, end.y, { steps: 60 });
  await settle(page);
  assert.equal(await page.evaluate(() => window.uploads), before);
  await page.mouse.up();
  await settle(page);
  assert.ok((await page.evaluate(() => window.uploads)) > before);
});

for (const [width, height] of [[375, 812], [820, 1180], [1280, 800]]) {
  appTest(`the toolbar fits a screen ${width} wide`, { house: null, viewport: { width, height } }, async (page) => {
    const boxes = await page.locator('button:visible').evaluateAll((all) => all.map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      const isInside = element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight;
      return { name: element.getAttribute('aria-label') ?? element.textContent, left, right, top, bottom, isInside };
    }));
    const names = boxes.map(({ name }) => name);
    for (const name of ['Select', 'Wall', 'Room', 'Door', 'Window', 'Stairs', 'Column', 'Balcony', 'Erase', 'Undo', 'Redo', 'Open an example']) assert.ok(names.includes(name), name);
    boxes.forEach((a, i) => {
      assert.ok(a.right - a.left >= 44 && a.bottom - a.top >= 44, `${a.name} is large enough`);
      assert.ok(a.left >= 0 && a.right <= width && a.top >= 0 && a.bottom <= height && a.isInside, `${a.name} is not cut off`);
      for (const b of boxes.slice(i + 1)) {
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${a.name} and ${b.name} overlap`);
      }
    });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

    assert.equal(await page.locator('.tool-button .label:visible').count(), 9, 'every tool says what it is');

    // The tools can be used from the keyboard, with a ring round the focused one.
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => [document.activeElement.textContent, getComputedStyle(document.activeElement).outlineStyle]);
    assert.deepEqual(focused, ['Room', 'solid']);
    await page.keyboard.press('Enter');
    assert.equal(await button(page, 'Room').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByText('Drag to draw a room').isVisible(), true);
  });
}
