import assert from 'node:assert/strict';
import { createHouse } from '../../src/house.js';
import { addRoom } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import {
  appTest, colourAt, differentPixels, drag, getHouse, getLift, penInput, settle, toScreen, touchInput, waitForLift,
} from './helpers.js';

const MIDDLE = { x: 640, y: 400 };
const TABLET = { viewport: { width: 820, height: 1180 }, touch: true };
const INK = [0x17, 0x17, 0x17];
const p = (x, z) => ({ x, z });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const slider = (page) => page.getByRole('slider', { name: 'Lift into 3D' });
const scaleOf = (page) => page.evaluate(() => window.houseBuilder.view.pixelsPerFoot);
const setLift = (page, lift) => page.evaluate((to) => window.houseBuilder.view.setLift(to), lift).then(() => settle(page));
const planAt = (page, { x, y }) => page.evaluate((at) => window.houseBuilder.view.screenToPlan(...at), [x, y]);
const gap = (a, b) => Math.hypot(a.x - b.x, (a.z ?? a.y) - (b.z ?? b.y));
const near = (a, b, most, label) => assert.ok(gap(a, b) <= most, `${label}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const CORNERS = [p(0, 0), p(36, 0), p(36, 24), p(0, 24)];
const cornersOnScreen = (page) => Promise.all(CORNERS.map((corner) => toScreen(page, corner)));

appTest('3D and Flat lift and lower the house', {}, async (page) => {
  assert.equal(await getLift(page), 0);
  // Every lift the page passes through.
  await page.evaluate(() => {
    window.seen = [];
    const watch = () => { window.seen.push(window.houseBuilder.lift); window.watching = requestAnimationFrame(watch); };
    watch();
  });
  await button(page, '3D').click();
  await waitForLift(page, 1);
  assert.equal(await slider(page).inputValue(), '1');
  await button(page, 'Flat').click();
  await waitForLift(page, 0);
  const seen = await page.evaluate(() => { cancelAnimationFrame(window.watching); return window.seen; });
  const top = seen.indexOf(1);
  const rising = seen.slice(0, top + 1);
  assert.ok(rising.filter((lift) => lift > 0 && lift < 1).length > 5, 'it moves gradually');
  assert.deepEqual(rising, rising.toSorted((a, b) => a - b));
});

const TURN_HINT = 'Drag to turn the house. Choose Flat to draw.';
const turnHint = (page) => page.getByRole('status').getByText(TURN_HINT);

appTest('the first lift says how to turn the house, until it is turned or lowered', {}, async (page) => {
  const lower = async () => {
    await button(page, 'Flat').click();
    await waitForLift(page, 0);
  };
  const raise = async () => {
    await button(page, '3D').click();
    await waitForLift(page, 1);
  };
  assert.equal(await turnHint(page).count(), 0);
  await raise();
  assert.equal(await turnHint(page).isVisible(), true);
  await drag(page, MIDDLE, { x: 700, y: 420 });
  assert.equal(await turnHint(page).count(), 0, 'turned');
  await lower();
  await raise();
  assert.equal(await turnHint(page).count(), 0, 'only the first time');

  // A click does nothing in 3D, so it says so again.
  await page.mouse.click(MIDDLE.x, MIDDLE.y);
  assert.equal(await turnHint(page).isVisible(), true);
  await lower();
  assert.equal(await turnHint(page).count(), 0, 'lowered');
  await page.mouse.click(MIDDLE.x, 500);
  assert.equal(await turnHint(page).count(), 0, 'not while flat');
});

appTest('the turning hint goes by itself', { reducedMotion: true, setup: (page) => page.clock.install() }, async (page) => {
  await button(page, '3D').click();
  assert.equal(await turnHint(page).isVisible(), true);
  await page.clock.runFor(7000);
  assert.equal(await turnHint(page).count(), 0);
});

for (const [size, viewport] of Object.entries({ 'a computer': { width: 1280, height: 800 }, 'a phone': { width: 375, height: 812 } })) {
  appTest(`the turning hint covers no control on ${size}, and an empty canvas has its own`, { house: null, viewport, reducedMotion: true }, async (page) => {
    await button(page, '3D').click();
    await page.mouse.click(viewport.width / 2, 300);
    assert.equal(await turnHint(page).count(), 0);
    await button(page, 'Flat').click();
    await button(page, 'Open an example').click();
    await button(page, '3D').click();
    const box = await page.locator('.notice').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= viewport.width);
    const others = await page.locator('button:visible:not(.notice button), input:visible').all();
    for (const other of others) {
      const { x, y, width, height } = await other.boundingBox();
      assert.ok(x >= box.x + box.width || x + width <= box.x || y >= box.y + box.height || y + height <= box.y);
    }
  });
}

appTest('pressing the canvas while the house comes down finishes that and draws', { house: addRoom(createHouse(), 0, p(0, 0), p(10, 10)) }, async (page) => {
  const [from, to] = [await toScreen(page, p(14, 1)), await toScreen(page, p(14, 8))];
  await button(page, '3D').click();
  await waitForLift(page, 1);
  await button(page, 'Wall').click();
  await page.mouse.move(from.x, from.y);
  await page.waitForTimeout(150);
  const before = await getLift(page);
  assert.ok(before > 0 && before < 1, `${before}`);
  await page.mouse.down();
  assert.equal(await getLift(page), 0);
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  const { walls } = (await getHouse(page)).floors[0];
  assert.equal(walls.length, 5);
  assert.deepEqual([walls[4].a, walls[4].b], [p(14, 1), p(14, 8)]);
  await page.waitForTimeout(800);
  assert.equal(await getLift(page), 0);
});

appTest('when the graphics stop, a notice says the house is saved until they return', { house: null }, async (page) => {
  await button(page, 'Open an example').click();
  await settle(page);
  const before = await page.locator('canvas').screenshot();
  await page.evaluate(() => {
    window.loss = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.loss.loseContext();
  });
  const notice = page.getByRole('status').getByText(/Your house is saved.*[Rr]eload/);
  await notice.waitFor();
  await page.evaluate(() => window.loss.restoreContext());
  await notice.waitFor({ state: 'detached' });
  await settle(page);
  assert.ok(await differentPixels(page, before, await page.locator('canvas').screenshot()) < 60, 'the drawing is back');
});

appTest('the canvas says what it shows', { reducedMotion: true }, async (page) => {
  const picture = (name) => page.getByRole('img', { name, exact: true });
  assert.equal(await picture('House drawing, Floor 1').count(), 1);
  await button(page, 'Floor 1').click();
  await page.getByRole('menuitemradio', { name: 'Floor 2' }).click();
  assert.equal(await picture('House drawing, Floor 2').count(), 1);
  await button(page, '3D').click();
  assert.equal(await picture('3D view of the house').count(), 1);
  await button(page, 'Flat').click();
  assert.equal(await picture('House drawing, Floor 2').count(), 1);
});

appTest('reduced motion switches at once', { reducedMotion: true }, async (page) => {
  const liftAfter = (name) => page.evaluate((text) => {
    [...document.querySelectorAll('.lift button')].find((element) => element.textContent === text).click();
    return window.houseBuilder.lift;
  }, name);
  assert.equal(await liftAfter('3D'), 1);
  assert.equal(await liftAfter('Flat'), 0);
});

appTest('the slider scrubs the lift, works with keys and stops a running lift', {}, async (page) => {
  const { x, y, width, height } = await slider(page).boundingBox();
  const at = (part) => ({ x: x + 11 + (width - 22) * part, y: y + height / 2 });
  await drag(page, at(0), at(0.5));
  const half = await getLift(page);
  assert.ok(Math.abs(half - 0.5) < 0.03, `${half}`);

  await page.keyboard.press('ArrowRight');
  assert.ok(Math.abs((await getLift(page)) - half - 0.05) < 0.011);
  await page.keyboard.press('End');
  assert.equal(await getLift(page), 1);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await getLift(page), 0.95);
  await page.keyboard.press('Home');
  assert.equal(await getLift(page), 0);

  await page.evaluate(() => {
    window.houseBuilder.view.animateLift(1);
    return new Promise((done) => setTimeout(done, 200));
  });
  await setLift(page, 0.3);
  await page.waitForTimeout(800);
  assert.equal(await getLift(page), 0.3);
});

appTest('the house stays put at both ends of the lift', {}, async (page) => {
  await button(page, 'Zoom in').click();
  await drag(page, MIDDLE, { x: 560, y: 350 }, { button: 'right' });
  for (const end of [0, 1]) {
    await setLift(page, end);
    const there = await cornersOnScreen(page);
    await setLift(page, Math.abs(end - 0.001));
    (await cornersOnScreen(page)).forEach((corner, i) => near(corner, there[i], 2, `beside ${end}`));
  }
});

appTest('dragging in 3D turns the house, which is remembered, and leaves its data alone', {}, async (page) => {
  const before = await getHouse(page);
  await setLift(page, 1);
  const start = await cornersOnScreen(page);
  await drag(page, MIDDLE, { x: 800, y: 340 });
  const turned = await cornersOnScreen(page);
  assert.ok(gap(start[0], turned[0]) > 20);

  await button(page, 'Flat').click();
  await waitForLift(page, 0);
  const flat = await cornersOnScreen(page);
  assert.ok(Math.abs(flat[0].y - flat[1].y) < 0.01, 'flat is never turned');
  await button(page, '3D').click();
  await waitForLift(page, 1);
  (await cornersOnScreen(page)).forEach((corner, i) => near(corner, turned[i], 0.01, 'turned'));

  await drag(page, MIDDLE, { x: 700, y: 460 }, { button: 'right' });
  (await cornersOnScreen(page)).forEach((corner, i) =>
    near(corner, { x: turned[i].x + 60, y: turned[i].y + 60 }, 0.01, 'panned'));

  await button(page, 'Show the whole house').click();
  (await cornersOnScreen(page)).forEach((corner, i) => near(corner, start[i], 0.01, 'fitted'));
  assert.deepEqual(await getHouse(page), before);
});

appTest('plan points and screen points agree, also after resizing', {}, async (page) => {
  const check = async () => {
    for (const lift of [0, 0.5, 1]) {
      await setLift(page, lift);
      for (const point of [...CORNERS, p(12.5, 7)]) {
        const back = await planAt(page, await toScreen(page, point));
        near(back, point, 0.05, `lift ${lift}`);
      }
    }
    await setLift(page, 0);
  };
  await check();
  const centreOf = async () => {
    const { x, y, width, height } = await page.locator('canvas').boundingBox();
    return planAt(page, { x: x + width / 2, y: y + height / 2 });
  };
  const [scale, centre] = [await scaleOf(page), await centreOf()];
  await page.setViewportSize({ width: 820, height: 1180 });
  await settle(page);
  assert.equal(await scaleOf(page), scale);
  near(await centreOf(), centre, 1e-6, 'centre');
  await check();

  // What is drawn matches too: the middle of a wall is black and a room is not.
  assert.deepEqual(await colourAt(page, await toScreen(page, p(20, 10))), INK);
  assert.ok((await colourAt(page, await toScreen(page, p(10.5, 10.5))))[0] > 150);
});

appTest('flat, a right drag pans, the wheel zooms round the pointer and a left drag leaves the view alone', {}, async (page) => {
  const start = await toScreen(page, p(0, 0));
  await drag(page, MIDDLE, { x: 700, y: 430 });
  near(await toScreen(page, p(0, 0)), start, 1e-9, 'left drag');
  await drag(page, MIDDLE, { x: 700, y: 430 }, { button: 'right' });
  near(await toScreen(page, p(0, 0)), { x: start.x + 60, y: start.y + 30 }, 0.01, 'right drag');

  const pointer = { x: 900, y: 250 };
  const under = await planAt(page, pointer);
  const scale = await scaleOf(page);
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.wheel(0, -120);
  await page.waitForFunction((old) => window.houseBuilder.view.pixelsPerFoot > old, scale);
  near(await planAt(page, pointer), under, 1e-6, 'under the pointer');

  const isPrevented = await page.evaluate(() => {
    const send = (target) => !target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    return [send(document.querySelector('canvas')), send(document.querySelector('header'))];
  });
  assert.deepEqual(isPrevented, [true, false]);
});

appTest('panning and zooming never lose the house or leave the paper', {}, async (page) => {
  const { x, y, width, height } = await page.locator('canvas').boundingBox();
  for (const lift of [0, 0.5, 1]) {
    await setLift(page, lift);
    for (const [dx, dy] of [[1e5, 1e5], [-1e5, 1e5], [0, -1e5]]) {
      for (const factor of [1e-6, 1e6, 1e-6]) {
        await page.evaluate(([across, down, by]) => {
          window.houseBuilder.view.zoomAt(by);
          window.houseBuilder.view.panBy(across, down);
        }, [dx, dy, factor]);
        const corners = await cornersOnScreen(page);
        const [xs, ys] = [corners.map((c) => c.x), corners.map((c) => c.y)];
        // In 3D the walls reach above the ground, so the ground itself may be just outside.
        const room = lift === 0 ? 0 : 9 * (await scaleOf(page));
        assert.ok(Math.max(...xs) > x && Math.min(...xs) < x + width, `lift ${lift}, across`);
        assert.ok(Math.max(...ys) > y && Math.min(...ys) < y + height + room, `lift ${lift}, down`);
        if (lift > 0) continue;
        for (const corner of [{ x, y }, { x: x + width, y: y + height }]) {
          const point = await planAt(page, corner);
          assert.ok(Math.abs(point.x) <= 1000.001 && Math.abs(point.z) <= 1000.001);
        }
      }
    }
    await page.evaluate(() => window.houseBuilder.view.fit());
  }
});

const SHED = addRoom(createHouse(), 0, p(0, 0), p(4, 4));
const commit = (page, house) => page.evaluate((next) => window.houseBuilder.commit(next), house).then(() => settle(page));
const callView = (page, name, ...values) =>
  page.evaluate(([method, args]) => window.houseBuilder.view[method](...args), [name, values]).then(() => settle(page));

appTest('after an edit leaves the house off the canvas, moving the view never jumps', {}, async (page) => {
  const far = p(36, 24);
  for (const lift of [0, 0.5, 1]) {
    await commit(page, exampleHouse());
    await setLift(page, 0);
    await callView(page, 'fit');
    await setLift(page, lift);
    await callView(page, 'zoomAt', 4);
    const at = await toScreen(page, far);
    await callView(page, 'panBy', 640 - at.x, 400 - at.y);
    await commit(page, SHED);
    for (const [name, ...values] of [['panBy', 3, 2], ['panBy', -3, -2], ['zoomAt', 1.01, 700, 450], ['zoomAt', 0.99, 700, 450]]) {
      const before = await toScreen(page, far);
      await callView(page, name, ...values);
      near(await toScreen(page, far), before, name === 'panBy' ? 4 : 15, `lift ${lift}, ${name} ${values}`);
    }
    // The house can still be brought back.
    const start = await toScreen(page, p(2, 2));
    await callView(page, 'panBy', 200, 150);
    assert.ok(gap(await toScreen(page, p(2, 2)), { x: start.x + 200, y: start.y + 150 }) < 5, `lift ${lift}, back`);
  }
});

appTest('after an edit leaves the house off the canvas, the wheel still zooms round the pointer', {}, async (page) => {
  const { x, y, width, height } = await page.locator('canvas').boundingBox();
  // Zoomed in on each far corner, then only a shed is left at the other one.
  for (const [lift, far, shed] of [[0, p(36, 24), SHED], [0, p(0, 0), addRoom(createHouse(), 0, p(32, 20), p(36, 24))], [1, p(36, 24), SHED]]) {
    await commit(page, exampleHouse());
    await setLift(page, lift);
    await callView(page, 'fit');
    await callView(page, 'zoomAt', 4);
    const at = await toScreen(page, far);
    await callView(page, 'panBy', 640 - at.x, 400 - at.y);
    await commit(page, shed);

    for (const pointer of [{ x: 640, y: 420 }, { x: 1000, y: 300 }, { x: 150, y: 650 }]) {
      await page.mouse.move(pointer.x, pointer.y);
      // As far out as in, so the house stays off the canvas: one in view is kept in view instead.
      for (const turn of [-100, -100, -100, 100, 100, 100]) {
        const [under, scale] = [await planAt(page, pointer), await scaleOf(page)];
        await page.mouse.wheel(0, turn);
        await page.waitForFunction((old) => window.houseBuilder.view.pixelsPerFoot !== old, scale);
        assert.ok(Math.abs((await scaleOf(page)) / scale - Math.exp(-turn * 0.0015)) < 1e-6);
        near(await toScreen(page, under), pointer, 1, `lift ${lift}, ${JSON.stringify(pointer)}, wheel ${turn}`);
      }
    }
    if (lift === 0) {
      for (const corner of [{ x, y }, { x: x + width, y: y + height }]) {
        const point = await planAt(page, corner);
        assert.ok(Math.abs(point.x) <= 1000.001 && Math.abs(point.z) <= 1000.001);
      }
    }

    // The shed can be dragged back into view, and Fit finds it.
    const middle = shed === SHED ? p(2, 2) : p(34, 22);
    const away = await toScreen(page, middle);
    await callView(page, 'panBy', 640 - away.x, 400 - away.y);
    near(await toScreen(page, middle), { x: 640, y: 400 }, 1, `lift ${lift}, panned back`);
    await callView(page, 'panBy', -5000, -5000);
    await button(page, 'Show the whole house').click();
    const { x: shownX, y: shownY } = await toScreen(page, middle);
    assert.ok(shownX > x && shownX < x + width && shownY > y && shownY < y + height, `lift ${lift}, fitted`);
  }
});

appTest('zooming at the edge of its limits never loses the house', {}, async (page) => {
  const { x, y, width, height } = await page.locator('canvas').boundingBox();
  for (const lift of [0, 1]) {
    await setLift(page, lift);
    await callView(page, 'fit');
    await callView(page, 'panBy', -1e5, -1e5);
    for (const [at, factor] of [[1200, 1.16], [1200, 1.16], [100, 0.9], [1200, 1.16], [1200, 1.16]]) {
      await callView(page, 'zoomAt', factor, at, 700);
      const corners = await cornersOnScreen(page);
      assert.ok(Math.max(...corners.map((corner) => corner.x)) > x && Math.min(...corners.map((corner) => corner.x)) < x + width);
      assert.ok(Math.max(...corners.map((corner) => corner.y)) > y && Math.min(...corners.map((corner) => corner.y)) < y + height);
    }
  }
});

appTest('after an edit, zooming, turning and lifting carry on from the view as it was', {}, async (page) => {
  await commit(page, addRoom(createHouse(), 0, p(-400, -300), p(400, 300)));
  await callView(page, 'fit');
  const small = await scaleOf(page);
  await commit(page, SHED);
  await callView(page, 'zoomAt', 1.01);
  assert.ok(Math.abs((await scaleOf(page)) / small - 1.01) < 1e-6);

  await commit(page, exampleHouse());
  await callView(page, 'fit');
  await callView(page, 'zoomAt', 4);
  await callView(page, 'panBy', -500, -400);
  await commit(page, SHED);
  const flat = await toScreen(page, p(30, 20));
  await setLift(page, 0.001);
  near(await toScreen(page, p(30, 20)), flat, 5, 'starting to lift');

  await commit(page, exampleHouse());
  await setLift(page, 1);
  await callView(page, 'fit');
  await callView(page, 'zoomAt', 4);
  await callView(page, 'panBy', -500, -300);
  await commit(page, SHED);
  const solid = await toScreen(page, p(30, 20));
  await callView(page, 'turnBy', 1, 0);
  near(await toScreen(page, p(30, 20)), solid, 20, 'turning');
});

appTest('Flat and 3D do nothing when already there, but stop a running lift', {
  setup: (page) => page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    window.countedFrames = 0;
    window.requestAnimationFrame = (run) => { window.countedFrames += 1; return ask(run); };
  }),
}, async (page) => {
  for (const lift of [0, 1]) {
    await setLift(page, lift);
    const frames = await page.evaluate(async (to) => {
      const { view } = window.houseBuilder;
      const during = async (act) => {
        const before = window.countedFrames;
        act();
        await new Promise((done) => setTimeout(done, 300));
        return window.countedFrames - before;
      };
      return [
        await during(() => view.animateLift(to)),
        await during(() => { view.animateLift(1 - to); view.animateLift(to); }),
      ];
    }, lift);
    assert.deepEqual(frames, [0, 1], `at ${lift}`);
    assert.equal(await getLift(page), lift);
  }
});

appTest('a palm resting while a pen draws moves nothing', TABLET, async (page) => {
  const [touch, pen] = [await touchInput(page), await penInput(page)];
  const corners = () => cornersOnScreen(page);
  const start = await corners();
  // The pen first, then a palm that lands as two touches.
  await pen('mousePressed', 400, 400);
  await touch('touchStart', [500, 700]);
  await touch('touchStart', [500, 700], [600, 760]);
  await touch('touchMove', [520, 720], [700, 860]);
  await pen('mouseMoved', 460, 430, true);
  await settle(page);
  assert.deepEqual(await corners(), start, 'pen first');
  await touch('touchEnd');
  await pen('mouseReleased', 460, 430);

  // The palm first.
  await touch('touchStart', [500, 700]);
  await pen('mousePressed', 400, 400);
  await touch('touchMove', [560, 760]);
  await pen('mouseMoved', 460, 430, true);
  await settle(page);
  assert.deepEqual(await corners(), start, 'palm first');
  await pen('mouseReleased', 460, 430);
  await touch('touchEnd');

  // Two fingers still zoom afterwards.
  const scale = await scaleOf(page);
  await touch('touchStart', [300, 600], [500, 600]);
  await touch('touchMove', [200, 600], [600, 600]);
  await touch('touchEnd');
  await settle(page);
  assert.ok(Math.abs((await scaleOf(page)) / scale - 2) < 0.001);
});

appTest('a cancelled touch ends its gesture, and the next one works', TABLET, async (page) => {
  const touch = await touchInput(page);
  const isDragging = () => page.evaluate(() => document.querySelector('canvas').classList.contains('is-dragging'));
  const scale = await scaleOf(page);
  await touch('touchStart', [300, 600], [500, 600]);
  await touch('touchMove', [280, 600], [520, 600]);
  assert.equal(await isDragging(), true);
  await touch('touchCancel');
  await settle(page);
  assert.equal(await isDragging(), false);

  await touch('touchStart', [300, 600], [500, 600]);
  await touch('touchMove', [200, 600], [600, 600]);
  await touch('touchEnd');
  await settle(page);
  assert.ok(Math.abs((await scaleOf(page)) / scale - 2.4) < 0.001);

  await setLift(page, 1);
  await touch('touchStart', [400, 600]);
  await touch('touchMove', [440, 600]);
  await touch('touchCancel');
  assert.equal(await isDragging(), false);
  const before = await toScreen(page, p(0, 0));
  await touch('touchStart', [400, 600]);
  await touch('touchMove', [500, 600]);
  await touch('touchEnd');
  await settle(page);
  assert.ok(gap(await toScreen(page, p(0, 0)), before) > 20);
});

appTest('one finger turns the house, and two pan and zoom', TABLET, async (page) => {
  const touch = await touchInput(page);
  const middle = { x: 400, y: 600 };
  const under = await planAt(page, middle);
  const scale = await scaleOf(page);
  await touch('touchStart', [350, 600]);
  await touch('touchMove', [300, 600]);
  await touch('touchStart', [300, 600], [500, 600]);
  await touch('touchMove', [250, 640], [650, 640]);
  await settle(page);
  assert.ok(Math.abs((await scaleOf(page)) / scale - 2) < 0.001);
  near(await planAt(page, { x: 450, y: 640 }), under, 0.01, 'between the fingers');

  // The finger that stays down doesn't drag anything.
  await touch('touchEnd', [250, 640]);
  const still = await toScreen(page, p(0, 0));
  await touch('touchMove', [100, 300]);
  await settle(page);
  near(await toScreen(page, p(0, 0)), still, 1e-9, 'one finger left');
  await touch('touchEnd');

  await setLift(page, 1);
  const before = await toScreen(page, p(0, 0));
  await touch('touchStart', [400, 600]);
  await touch('touchMove', [500, 600]);
  await touch('touchEnd');
  await settle(page);
  assert.ok(gap(await toScreen(page, p(0, 0)), before) > 20);
  assert.equal(await page.evaluate(() => window.scrollY + window.visualViewport.scale), 1);
});

// Safari's own pinch events, which Chrome never sends. Returns whether each was cancelled.
const gesture = (page, selector, { x, y }, ...scales) => page.evaluate(([target, clientX, clientY, steps]) =>
  steps.map((scale, i) => {
    const event = new Event(i === 0 ? 'gesturestart' : 'gesturechange', { bubbles: true, cancelable: true });
    return !document.querySelector(target).dispatchEvent(Object.assign(event, { scale, clientX, clientY }));
  }), [selector, x, y, scales]);

appTest('a trackpad pinch in Safari zooms round the pointer', TABLET, async (page) => {
  const pointer = { x: 300, y: 500 };
  const under = await planAt(page, pointer);
  const start = await scaleOf(page);
  const isScale = async (times, label) => {
    const actual = (await scaleOf(page)) / start;
    assert.ok(Math.abs(actual - times) < 1e-6, `${label}: ${actual} is not ${times}`);
  };
  // Scales count from the start of each pinch.
  assert.deepEqual(await gesture(page, 'canvas', pointer, 1, 1.2, 1.5), [true, true, true]);
  await isScale(1.5, 'apart');
  near(await planAt(page, pointer), under, 1e-6, 'under the pointer');
  await gesture(page, 'canvas', pointer, 1, 0.8);
  await isScale(1.2, 'together');
  assert.deepEqual(await gesture(page, 'header', pointer, 1, 2), [false, false]);
  await isScale(1.2, 'outside the canvas');

  // An iPad sends these beside its touches, which already zoom.
  const touch = await touchInput(page);
  await touch('touchStart', [300, 600], [500, 600]);
  assert.deepEqual(await gesture(page, 'canvas', pointer, 1, 1.5), [true, true]);
  await isScale(1.2, 'with fingers down');
  await touch('touchEnd');
});

appTest('drawing happens once per change and stops while idle', {
  setup: (page) => page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    window.countedFrames = 0;
    window.requestAnimationFrame = (run) => { window.countedFrames += 1; return ask(run); };
  }),
}, async (page) => {
  const during = (action) => page.evaluate(async (name) => {
    const before = window.countedFrames;
    const { view } = window.houseBuilder;
    if (name === 'changes') for (let i = 0; i < 10; i += 1) { view.panBy(1, 1); view.zoomAt(1.01); }
    if (name === 'lift') { view.animateLift(1); await new Promise((done) => setTimeout(done, 1200)); return 0; }
    await new Promise((done) => setTimeout(done, 300));
    return window.countedFrames - before;
  }, action);
  assert.equal(await during('nothing'), 0);
  assert.equal(await during('changes'), 1);
  await during('lift');
  assert.equal(await during('nothing'), 0);
});

appTest('the canvas is as sharp as the screen, up to twice the size', {}, async (page) => {
  const session = await page.context().newCDPSession(page);
  const { width, height } = await page.locator('canvas').boundingBox();
  for (const [ratio, used] of [[2, 2], [3, 2], [1.5, 1.5]]) {
    await session.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: ratio, mobile: false });
    // Emulation changes the ratio without the event a real screen sends.
    await page.evaluate(() => window.houseBuilder.view.render());
    await settle(page);
    const pixels = await page.evaluate(() => { const { canvas } = window.houseBuilder.view; return [canvas.width, canvas.height]; });
    assert.deepEqual(pixels, [width * used, height * used], `ratio ${ratio}`);
  }
});

appTest('old models are freed', {
  setup: (page) => page.addInitScript(() => {
    window.buffers = 0;
    const { createBuffer, deleteBuffer } = WebGL2RenderingContext.prototype;
    Object.assign(WebGL2RenderingContext.prototype, {
      createBuffer() { window.buffers += 1; return createBuffer.call(this); },
      deleteBuffer(buffer) { window.buffers -= 1; return deleteBuffer.call(this, buffer); },
    });
  }),
}, async (page) => {
  const buffersAfterLoad = async () => {
    await page.evaluate(() => window.houseBuilder.load(window.houseBuilder.house));
    await setLift(page, 1);
    await setLift(page, 0);
    return page.evaluate(() => window.buffers);
  };
  const first = await buffersAfterLoad();
  assert.ok(first > 50);
  for (let i = 0; i < 3; i += 1) assert.equal(await buffersAfterLoad(), first);
});

appTest('flat, half lifted and 3D all draw, and look different', {}, async (page) => {
  const shots = [];
  for (const lift of [0, 0.5, 1]) {
    await setLift(page, lift);
    shots.push(await page.locator('canvas').screenshot());
  }
  // Far more than the slider's knob, which moves over the canvas.
  for (const [one, other] of [[0, 1], [1, 2], [0, 2]]) {
    const changed = await differentPixels(page, shots[one], shots[other]);
    assert.ok(changed > 5000, `${one} and ${other}: ${changed} pixels`);
  }
});

appTest('Floor 1 shows in grey under Floor 2', { house: addRoom(exampleHouse(), 1, p(0, 0), p(10, 24)) }, async (page) => {
  const colours = async () => Promise.all([p(20, 10), p(10, 14)].map(async (point) => colourAt(page, await toScreen(page, point))));
  const [divider, upstairs] = await colours();
  assert.deepEqual(divider, INK);
  assert.ok(upstairs[0] > 150, 'Floor 2 does not show on Floor 1');
  await page.evaluate(() => window.houseBuilder.setFloor(1));
  await settle(page);
  assert.deepEqual(await colours(), [[0xd9, 0xdc, 0xdf], INK]);
});

appTest('wall tops turn from black to white by a quarter of the lift', {}, async (page) => {
  const reds = [];
  for (const lift of [0, 0.08, 0.16, 0.25, 0.5]) {
    await setLift(page, lift);
    reds.push((await colourAt(page, await toScreen(page, p(20, 10))))[0]);
  }
  assert.equal(reds[0], 0x17);
  assert.ok(reds[1] > reds[0] && reds[2] > reds[1] && reds[2] < 255, `${reds}`);
  assert.deepEqual(reds.slice(3), [255, 255]);
});

appTest('every mobile control is named and large enough to touch', {
  viewport: { width: 375, height: 812 }, touch: true, reducedMotion: true,
}, async (page) => {
  page.setDefaultTimeout(6000);
  const names = ['Select', 'Multi', 'Wall', 'Room', 'Door', 'Window', 'Stairs', 'Column', 'Balcony', 'Erase',
    'Floor 1', 'Add floor', 'Undo', 'Redo', 'File', 'Plan', '3D', 'Walk', 'Materials', 'Minimize tools', 'Show the whole house'];
  for (const name of names) await button(page, name).waitFor();
  for (const [width, height] of [[320, 600], [375, 812], [390, 844], [430, 932], [568, 320], [667, 375], [800, 1024], [820, 1180], [1194, 834]]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    const controls = page.locator('.essentials button:visible, .dock button:visible, .finish-zone > button:visible, .zoom button:visible');
    const boxes = await controls.evaluateAll((items) => items.map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height, text: el.innerText.trim(), name: el.getAttribute('aria-label') };
    }));
    assert.ok(boxes.length >= names.length);
    for (const box of boxes) {
      const at = box.name + ' at ' + width;
      assert.ok(box.name, at);
      assert.equal(box.text, '', at);
      assert.ok(box.width >= 44 && box.height >= 44, at);
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, at);
    }
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) =>
      assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
        a.name + ' overlaps ' + b.name + ' at ' + width)));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
});

appTest('without 3D graphics the page says so', {
  house: null,
  setup: (page) => page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; }),
}, async (page) => {
  const message = page.getByRole('alert');
  assert.equal(await message.textContent(), 'This page needs 3D graphics, and this browser has them turned off.');
  assert.equal(await page.locator('button, input').count(), 0);
});
