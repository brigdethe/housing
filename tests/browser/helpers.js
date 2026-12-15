import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { exampleHouse } from '../../src/example.js';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const HOST = '127.0.0.1';
const DESKTOP = { width: 1280, height: 800 };

// Runs every step even when one throws, then throws the first problem.
async function runAll(steps) {
  const problems = [];
  for (const step of steps) {
    try {
      await step();
    } catch (problem) {
      problems.push(problem);
    }
  }
  if (problems.length > 0) throw problems[0];
}

// Opens a page in Chrome. `setup(page)` runs before it loads. `close` also fails if the
// page logged an error.
export async function openPage(url, { viewport = DESKTOP, touch = false, reducedMotion = false, setup } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const close = () => runAll([() => browser.close(), () => assert.deepEqual(errors, [], 'the page logged errors')]);
  try {
    const context = await browser.newContext({
      viewport, hasTouch: touch, reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
    });
    const page = await context.newPage();
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    page.on('pageerror', (error) => errors.push(error.stack ?? String(error)));
    await setup?.(page);
    await page.goto(url);
    return { page, close };
  } catch (problem) {
    await browser.close();
    throw problem;
  }
}

// Starts the app on a free port with the given house, by default the example. Pass `house`
// as null to keep whatever the page starts with.
export async function openApp({ house = exampleHouse(), ...options } = {}) {
  const server = await createServer({ root: ROOT, logLevel: 'error', server: { host: HOST, port: 0 } });
  try {
    await server.listen();
    const { page, close } = await openPage(`http://${HOST}:${server.httpServer.address().port}/`, options);
    const closeAll = () => runAll([close, () => server.close()]);
    try {
      if (house) {
        await page.waitForFunction(() => window.houseBuilder?.view);
        await page.evaluate((loaded) => window.houseBuilder.load(loaded), house);
        await settle(page);
      }
      return { page, close: closeAll };
    } catch (problem) {
      await closeAll().catch(() => {});
      throw problem;
    }
  } catch (problem) {
    await server.close();
    throw problem;
  }
}

// A test with the app open, which is closed again whatever happens.
export function appTest(name, options, run) {
  test(name, async () => {
    const { page, close } = await openApp(options);
    await runAll([() => run(page), close]);
  });
}

// Waits until the page has drawn its latest change.
export const settle = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

export const getHouse = (page) => page.evaluate(() => window.houseBuilder.house);
export const getLift = (page) => page.evaluate(() => window.houseBuilder.lift);
export const toScreen = (page, point) => page.evaluate((p) => window.houseBuilder.view.planToScreen(p), point);

export async function waitForLift(page, lift) {
  await page.waitForFunction((wanted) => window.houseBuilder.lift === wanted, lift);
  await settle(page);
}

export async function drag(page, from, to, { button = 'left', steps = 8 } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button });
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up({ button });
}

// Drags between two plan points.
export async function dragPlan(page, from, to, options) {
  await drag(page, await toScreen(page, from), await toScreen(page, to), options);
}

// The [red, green, blue] shown at a point of the screen.
export async function colourAt(page, { x, y }) {
  const shot = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const paint = new OffscreenCanvas(1, 1).getContext('2d');
    paint.drawImage(image, 0, 0);
    return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, shot.toString('base64'));
}

// Sends real touches, each listed as [x, y, id]. A list holds every finger that is down.
export async function touchInput(page) {
  const session = await page.context().newCDPSession(page);
  return (type, ...points) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id], i) => ({ x, y, id: id ?? i })) });
}

// Sends pen events, with the tip down or up.
export async function penInput(page) {
  const session = await page.context().newCDPSession(page);
  return (type, x, y, isDown = type === 'mousePressed') => session.send('Input.dispatchMouseEvent', {
    type, x, y, pointerType: 'pen', button: isDown || type === 'mouseReleased' ? 'left' : 'none', buttons: isDown ? 1 : 0, clickCount: 1,
  });
}

export const button = (page, name) => page.getByRole('button', { name, exact: true });
// An entry of the menu that is open.
export const menuItem = (page, name) => page.locator('[role^="menuitem"]:visible').and(page.getByLabel(name, { exact: true }));
export const setLift = (page, lift) => page.evaluate((to) => window.houseBuilder.view.setLift(to), lift).then(() => settle(page));
export const commit = (page, house) => page.evaluate((next) => window.houseBuilder.commit(next), house).then(() => settle(page));

// How many pixels of two screenshots of the same size are clearly different.
export const differentPixels = (page, ...shots) => page.evaluate(async (both) => {
  const [one, two] = await Promise.all(both.map(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const paint = new OffscreenCanvas(image.width, image.height).getContext('2d');
    paint.drawImage(image, 0, 0);
    return paint.getImageData(0, 0, image.width, image.height).data;
  }));
  if (one.length !== two.length) return Infinity;
  let count = 0;
  for (let i = 0; i < one.length; i += 4) if (Math.abs(one[i] - two[i]) > 40) count += 1;
  return count;
}, shots.map((shot) => shot.toString('base64')));
