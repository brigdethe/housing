import assert from 'node:assert/strict';
import { createHouse, LIMITS } from '../../src/house.js';
import { addFloor, addOpening, addRoom, addStairs, addWall, copyOutsideWalls, moveWallEnd, setRoof } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import {
  appTest, button, colourAt, commit, differentPixels, dragPlan, getHouse, menuItem, setLift, settle, toScreen, waitForLift,
} from './helpers.js';

const INK = [0x17, 0x17, 0x17];
const GUIDE = [0xd9, 0xdc, 0xdf];
const OPEN = 'Close the outside walls first';
const SHAPE = 'Sloped roofs need a rectangular house';
const FLAT_FLOORS = ['Floor 1', 'Floor 2'];
const TOUCH = { viewport: { width: 820, height: 1180 }, touch: true };
const p = (x, z) => ({ x, z });
const choose = async (page, name) => {
  if (!/^(Floor |All floors|Remove top floor)/.test(name)) return button(page, name).click();
  await page.locator('.floors .menu-button').click();
  await menuItem(page, name).click();
};
const lShape = () => addRoom(addRoom(createHouse(), 0, p(0, 0), p(20, 10)), 0, p(0, 10), p(8, 24));
const twoFloors = () => copyOutsideWalls(exampleHouse());
const withoutFloor = (house, floor) => ({ ...house, floors: house.floors.map((data, i) => (i === floor ? { walls: [], openings: [] } : data)) });
const viewNow = (page) => page.evaluate(() => {
  const { view } = window.houseBuilder;
  return [view.planToScreen({ x: 0, z: 0 }), view.planToScreen({ x: 36, z: 24 }), view.pixelsPerFoot];
});
const chosen = (page) => page.locator('.floors .menu-button').allTextContents();
async function lift(page) {
  await choose(page, '3D');
  await waitForLift(page, 1);
}
async function lower(page) {
  await choose(page, 'Flat');
  await waitForLift(page, 0);
}
async function chooseRoof(page, name) {
  await choose(page, 'Roof');
  await menuItem(page, name).click();
  await settle(page);
}
const shot = (page) => page.locator('canvas').screenshot();

appTest('Copy outside walls fills Floor 2 in one step, over a grey Floor 1', {}, async (page) => {
  const copy = button(page, 'Copy outside walls');
  assert.equal(await copy.isVisible(), false, 'not on Floor 1');
  await choose(page, 'Floor 2');
  assert.deepEqual(await chosen(page), ['Floor 2']);
  await settle(page);
  assert.deepEqual(await colourAt(page, await toScreen(page, p(20, 10))), GUIDE);
  const before = await getHouse(page);
  await copy.click();
  const { floors } = await getHouse(page);
  assert.deepEqual([floors[1].walls.length, floors[1].openings.length], [4, 0]);
  assert.equal(await copy.isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Wall', 'the focus moves to the tool');
  await settle(page);
  assert.deepEqual(await colourAt(page, await toScreen(page, p(20, 10))), GUIDE);
  assert.deepEqual(await colourAt(page, await toScreen(page, p(36, 10))), INK);
  await choose(page, 'Undo');
  assert.deepEqual(await getHouse(page), before);
  assert.equal(await copy.isVisible(), true);
  assert.equal(await button(page, 'Undo').isEnabled(), false);

  // Drawing a wall there also ends the offer.
  await dragPlan(page, p(5, 5), p(15, 5));
  assert.equal((await getHouse(page)).floors[1].walls.length, 1);
  assert.equal(await copy.isVisible(), false);
});

appTest('Copy outside walls needs closed outside walls', { house: addWall(addFloor(createHouse()), 0, p(0, 0), p(9, 0)) }, async (page) => {
  await choose(page, 'Floor 2');
  assert.equal(await button(page, 'Copy outside walls').isVisible(), false);
  assert.equal(await page.getByText('Drag to draw a wall').isVisible(), true);
  // It says why, in the same words as the Roof menu.
  const reason = page.locator('.start').getByText(OPEN);
  assert.equal(await reason.isVisible(), true);
  await choose(page, 'Floor 1');
  assert.equal(await reason.isVisible(), false);
  await commit(page, addRoom(await getHouse(page), 0, p(0, 0), p(9, 9)));
  await choose(page, 'Floor 2');
  assert.deepEqual([await button(page, 'Copy outside walls').isVisible(), await reason.isVisible()], [true, false]);
  await commit(page, addWall(createHouse(), 0, p(0, 0), p(9, 0)));
  await commit(page, createHouse());
  assert.equal(await reason.isVisible(), false, 'not while Floor 1 is empty too');
});

appTest('switching floors keeps the view and the tool, including Stairs', {}, async (page) => {
  await choose(page, 'Room');
  await page.evaluate(() => { window.houseBuilder.view.zoomAt(1.7, 300, 300); window.houseBuilder.view.panBy(40, 25); });
  const before = await viewNow(page);
  for (const name of ['Floor 2', 'Floor 1']) {
    await choose(page, name);
    await settle(page);
    assert.deepEqual(await viewNow(page), before, name);
    assert.equal(await button(page, 'Room').getAttribute('aria-pressed'), 'true');
  }
  await choose(page, 'Stairs');
  await choose(page, 'Floor 2');
  assert.equal(await button(page, 'Stairs').getAttribute('aria-pressed'), 'true');
});

appTest('stacked stairs on Floor 2 by keyboard and touch add Floor 3 in one step', {
  house: addStairs(twoFloors(), p(10, 12)), ...TOUCH,
}, async (page) => {
  await button(page, 'Floor 1').tap();
  await menuItem(page, 'Floor 2').tap();
  await button(page, 'Stairs').focus();
  await page.keyboard.press('Enter');
  const { x, y } = await toScreen(page, p(10, 12));
  await page.touchscreen.tap(x, y);
  const built = await getHouse(page);
  assert.deepEqual(built.stairs.map((s) => [s.floor, s.x, s.z]), [[0, 10, 12], [1, 10, 12]]);
  assert.equal(built.floors.length, 3);
  assert.deepEqual(await chosen(page), ['Floor 2']);
  await button(page, 'Undo').tap();
  assert.equal((await getHouse(page)).floors.length, 2);
  await button(page, 'Redo').tap();
  assert.deepEqual(await getHouse(page), built);
  assert.deepEqual(await chosen(page), ['Floor 2']);
  await choose(page, 'Remove top floor');
  await button(page, 'Cancel').tap();
  assert.deepEqual(await getHouse(page), built);
  await choose(page, 'Remove top floor');
  await button(page, 'Remove').tap();
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.deepEqual((await getHouse(page)).stairs, built.stairs.slice(0, 1));
});

appTest('undo and redo go to the floor they change', { house: exampleHouse() }, async (page) => {
  await dragPlan(page, p(5, 5), p(15, 5));
  await choose(page, 'Floor 2');
  await choose(page, 'Copy outside walls');
  await choose(page, 'Floor 1');
  await choose(page, 'Undo');
  assert.equal((await getHouse(page)).floors[1].walls.length, 0);
  assert.deepEqual(await chosen(page), ['Floor 2'], 'where the walls went away');
  await choose(page, 'Undo');
  assert.deepEqual(await chosen(page), ['Floor 1']);
  await choose(page, 'Redo');
  assert.deepEqual(await chosen(page), ['Floor 1'], 'it stays where the change shows');
  await choose(page, 'Redo');
  assert.deepEqual(await chosen(page), ['Floor 2']);
  // Stairs belong to Floor 1.
  await choose(page, 'Floor 1');
  await commit(page, addStairs(await getHouse(page), p(10, 14)));
  await choose(page, 'Floor 2');
  await page.keyboard.press('Control+z');
  assert.deepEqual(await chosen(page), ['Floor 1']);
});

appTest('undoing a roof while flat says what changed', {}, async (page) => {
  await lift(page);
  await chooseRoof(page, 'Gable');
  await lower(page);
  await choose(page, 'Undo');
  assert.equal((await getHouse(page)).roof, 'none');
  assert.equal(await page.getByRole('status').getByText('The roof is now off.').isVisible(), true);
  await choose(page, 'Redo');
  assert.equal(await page.getByRole('status').getByText('The roof is now a gable roof.').isVisible(), true);
});

appTest('in 3D each floor shows alone, without moving the view or changing the house', { house: twoFloors(), reducedMotion: true }, async (page) => {
  let house = twoFloors();
  house = addOpening(house, 1, 'window', house.floors[1].walls[0].id, 8);
  await commit(page, house);
  await lift(page);
  assert.deepEqual(await chosen(page), ['All floors']);
  const both = await shot(page);
  const before = await viewNow(page);
  const shots = {};
  for (const name of FLAT_FLOORS) {
    await choose(page, name);
    await settle(page);
    assert.deepEqual(await chosen(page), [name]);
    assert.deepEqual(await viewNow(page), before, name);
    assert.deepEqual(await getHouse(page), house);
    shots[name] = await shot(page);
  }
  assert.equal(await button(page, 'Undo').isEnabled(), true, 'only the commit above');
  assert.ok(await differentPixels(page, shots['Floor 1'], both) > 5000);
  // Floor 1 looks like a single storey. Floor 2 stays identical even
  // over a much larger ground floor, which changes the combined view.
  for (const [i, name] of FLAT_FLOORS.entries()) {
    await choose(page, 'All floors');
    const changed = i === 0 ? withoutFloor(house, 1) : addRoom(house, 0, p(0, 24), p(36, 32));
    await commit(page, changed);
    assert.deepEqual(await getHouse(page), changed);
    if (i === 1) {
      assert.ok(await differentPixels(page, both, await shot(page)) > 5000);
      await choose(page, name);
      await settle(page);
      assert.deepEqual(await page.evaluate(() => window.houseBuilder.shownParts), [name]);
    }
    assert.deepEqual(await viewNow(page), before);
    assert.ok(await differentPixels(page, shots[name], await shot(page)) < 60, `only ${name}`);
  }
  await choose(page, 'All floors');
  await commit(page, house);
  await settle(page);
  assert.ok(await differentPixels(page, await shot(page), both) < 60);
});

appTest('stairs show with Floor 1 and not with Floor 2', { house: twoFloors(), reducedMotion: true }, async (page) => {
  const seen = {};
  await lift(page);
  for (const [key, house] of [['without', twoFloors()], ['with', addStairs(twoFloors(), p(10, 12))]]) {
    await commit(page, house);
    await choose(page, 'Floor 1');
    await settle(page);
    seen[key] = await shot(page);
    await choose(page, 'All floors');
  }
  assert.ok(await differentPixels(page, seen.with, seen.without) > 500);
  // Alone, Floor 2 only has the hole: nothing shows below its slab.
  await choose(page, 'Floor 2');
  await settle(page);
  const names = await page.evaluate(() => window.houseBuilder.shownParts);
  assert.deepEqual(names, ['Floor 2']);
});

appTest('lifting starts with both floors, and lowering returns to the floor being drawn or shown alone', { house: twoFloors(), reducedMotion: true }, async (page) => {
  await choose(page, 'Floor 2');
  await lift(page);
  assert.deepEqual(await chosen(page), ['All floors']);
  await choose(page, 'Floor 1');
  await choose(page, 'All floors');
  await lower(page);
  assert.deepEqual(await chosen(page), ['Floor 2'], 'with both, the one drawn before');
  for (const name of FLAT_FLOORS) {
    await lift(page);
    await choose(page, name);
    await lower(page);
    assert.deepEqual(await chosen(page), [name], 'the one that showed');
  }
  // The slider does the same.
  await lift(page);
  await choose(page, 'Floor 1');
  await page.getByRole('slider').focus();
  await page.keyboard.press('Home');
  assert.deepEqual(await chosen(page), ['Floor 1']);
  await choose(page, 'Floor 2');
  assert.equal(await page.locator('.floors .menu-panel').getByText('All floors').count(), 0);
  await lift(page);
  assert.deepEqual(await chosen(page), ['All floors']);
  // A focused control that goes hands the keyboard on.
  await button(page, 'All floors').focus();
  await page.evaluate(() => window.houseBuilder.view.setLift(0));
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Floor 2');
});

appTest('a floor chosen while the house comes down is the one to draw', { house: exampleHouse() }, async (page) => {
  for (const delay of [50, 200, 400]) {
    await lift(page);
    await choose(page, 'Flat');
    await page.waitForTimeout(delay);
    await page.evaluate(() => {
      document.querySelector('.floors .menu-button').click();
      [...document.querySelectorAll('.floors .menu-item')].find((one) => one.textContent === 'Floor 2').click();
    });
    await waitForLift(page, 0);
    assert.deepEqual(await chosen(page), ['Floor 2'], `after ${delay} ms`);
    assert.equal(await page.locator('.notice').count(), 0);
    await choose(page, 'Floor 1');
  }
  // "All floors" is no floor to draw, and going up again shows what it did.
  await lift(page);
  await page.evaluate(() => {
    const press = (name) => [...document.querySelectorAll('.lift button')].find((one) => one.textContent === name).click();
    press('Flat');
    document.querySelector('.floors .menu-button').click();
    if (document.querySelector('.floors .menu-panel').textContent.includes('All floors')) throw Error('All floors shown flat');
    press('3D');
  });
  await waitForLift(page, 1);
  assert.deepEqual(await chosen(page), ['All floors']);
});

appTest('Stairs chosen while Floor 2 shows alone stays there', { house: twoFloors(), reducedMotion: true }, async (page) => {
  await lift(page);
  await choose(page, 'Floor 2');
  await choose(page, 'Stairs');
  assert.deepEqual(await chosen(page), ['Floor 2']);
  assert.equal(await button(page, 'Stairs').getAttribute('aria-pressed'), 'true');
});

appTest('an empty floor cannot be shown alone, and says why', { reducedMotion: true }, async (page) => {
  await lift(page);
  await button(page, 'All floors').click();
  const second = menuItem(page, 'Floor 2');
  assert.equal(await second.getAttribute('aria-disabled'), 'true');
  await second.focus();
  await page.keyboard.press('Space');
  assert.equal(await second.getByText('Nothing is drawn on Floor 2 yet').isVisible(), true);
  assert.deepEqual(await chosen(page), ['All floors']);
  await page.keyboard.press('Escape');
  await lower(page);
  await button(page, 'Floor 1').click();
  assert.equal(await second.getAttribute('aria-disabled'), null, 'flat, it can be drawn on');

  await second.click();
  await choose(page, 'Copy outside walls');
  await lift(page);
  await choose(page, 'Floor 2');
  assert.deepEqual(await chosen(page), ['Floor 2']);
  await choose(page, 'Undo');
  assert.deepEqual(await chosen(page), ['All floors'], 'never a blank canvas');
});

appTest('undo in 3D shows what it changed', { house: twoFloors(), reducedMotion: true }, async (page) => {
  await commit(page, addWall(await getHouse(page), 1, p(5, 5), p(15, 5)));
  await lift(page);
  await choose(page, 'Floor 1');
  await choose(page, 'Undo');
  assert.deepEqual(await chosen(page), ['All floors']);
  await chooseRoof(page, 'Hip');
  await choose(page, 'Floor 1');
  await choose(page, 'Undo');
  assert.equal((await getHouse(page)).roof, 'none');
  assert.deepEqual(await chosen(page), ['All floors']);
});

appTest('the roof goes on, steps aside for one floor and comes back with All floors', { house: twoFloors(), reducedMotion: true }, async (page) => {
  assert.equal(await button(page, 'Roof').isVisible(), false, 'not while flat');
  await lift(page);
  const bare = await shot(page);
  await chooseRoof(page, 'Gable');
  assert.equal((await getHouse(page)).roof, 'gable');
  const before = await viewNow(page);
  const roofed = await shot(page);
  assert.ok(await differentPixels(page, bare, roofed) > 5000);
  await choose(page, 'Floor 2');
  await settle(page);
  assert.equal((await getHouse(page)).roof, 'gable', 'it is still on');
  assert.deepEqual(await page.evaluate(() => window.houseBuilder.shownParts), ['Floor 2']);
  await choose(page, 'Roof');
  assert.equal(await page.getByText('The roof shows with all floors.').isVisible(), true);
  await page.keyboard.press('Escape');
  await choose(page, 'All floors');
  await settle(page);
  assert.equal(await differentPixels(page, await shot(page), roofed), 0);
  assert.deepEqual(await viewNow(page), before);

  // Choosing a roof shows it.
  await choose(page, 'Floor 1');
  await chooseRoof(page, 'Hip');
  assert.deepEqual(await chosen(page), ['All floors']);
  await choose(page, 'Undo');
  await settle(page);
  assert.equal(await differentPixels(page, await shot(page), roofed), 0, 'undo shows in 3D');
});

appTest('roofs that do not fit are greyed out with the reason', { house: lShape(), reducedMotion: true }, async (page) => {
  const reasonOf = (name) => menuItem(page, name).evaluate((item) => {
    const id = item.getAttribute('aria-describedby');
    return item.ariaDisabled === 'true' ? document.getElementById(id).textContent : null;
  });
  const reasons = async () => Promise.all(['Off', 'Flat', 'Gable', 'Hip'].map(reasonOf));
  await lift(page);
  await choose(page, 'Roof');
  assert.deepEqual(await reasons(), [null, null, SHAPE, SHAPE]);
  assert.equal(await page.getByText(SHAPE).first().isVisible(), true);
  await menuItem(page, 'Gable').click({ force: true });
  assert.equal((await getHouse(page)).roof, 'none');
  assert.equal(await menuItem(page, 'Gable').isVisible(), true, 'the menu stays open');
  await page.keyboard.press('Escape');

  await commit(page, addWall(createHouse(), 0, p(0, 0), p(9, 0)));
  await choose(page, 'Roof');
  assert.deepEqual(await reasons(), [null, OPEN, OPEN, OPEN]);
  await page.keyboard.press('Escape');

  await commit(page, exampleHouse());
  await choose(page, 'Roof');
  assert.deepEqual(await reasons(), [null, null, null, null]);
  await menuItem(page, 'Gable').click();

  // Reshaped, the house shows a flat roof, but the choice is kept.
  await commit(page, moveWallEnd(await getHouse(page), 0, p(0, 0), p(-6, -4)));
  await choose(page, 'Roof');
  assert.equal(await menuItem(page, 'Gable').getAttribute('aria-checked'), 'true');
  assert.equal(await reasonOf('Gable'), SHAPE);
  assert.equal(await page.getByText('Showing a flat roof for now, because a gable roof needs a rectangular house.').isVisible(), true);
  await page.keyboard.press('Escape');
  await choose(page, 'Undo');
  await choose(page, 'Roof');
  assert.equal(await page.getByText('Showing a flat roof').isVisible(), false);
});

appTest('lifting while Floor 2 is drawn never darkens the paper', { house: addRoom(exampleHouse(), 1, p(0, 0), p(10, 24)) }, async (page) => {
  await choose(page, 'Floor 2');
  const points = { 'the guide': p(30, 12), 'a wall': p(10, 14) };
  const last = {};
  for (const at of [0, 0.02, 0.05, 0.08, 0.12, 0.16, 0.2, 0.25]) {
    await setLift(page, at);
    // Walls rise, so what was drawn on the ground is looked for where the wall's top went.
    const scale = await page.evaluate(() => window.houseBuilder.view.pixelsPerFoot);
    for (const [name, point] of Object.entries(points)) {
      const height = name === 'the guide' ? 9 : 19;
      const { x, y } = await toScreen(page, point);
      const [red] = await colourAt(page, { x, y: y - height * at * Math.sin((at * 55 * Math.PI) / 180) * scale });
      assert.ok(red >= (last[name] ?? 0) - 1, `${name} at ${at}: ${red} after ${last[name]}`);
      last[name] = red;
    }
  }
  assert.deepEqual(last, { 'the guide': 255, 'a wall': 255 });
});
appTest('lifting while Floor 1 is drawn, Floor 2 does not flash over it', { house: addRoom(exampleHouse(), 1, p(4, 4), p(16, 20)) }, async (page) => {
  // The middle of a Floor 2 wall, where Floor 1 has nothing.
  for (const at of [0.05, 0.1, 0.15]) {
    await setLift(page, at);
    const scale = await page.evaluate(() => window.houseBuilder.view.pixelsPerFoot);
    const { x, y } = await toScreen(page, p(16, 10.25));
    const [red] = await colourAt(page, { x, y: y - 19 * at * Math.sin((at * 55 * Math.PI) / 180) * scale });
    assert.ok(red > 240, `${red} at ${at}`);
  }
});

appTest('openings on Floor 2 stay clear over the grey walls of Floor 1', {
  house: addOpening(addOpening(addRoom(addRoom(addFloor(createHouse()), 0, p(0, 0), p(36, 24)), 1, p(0, 0), p(36, 24)), 1, 'door', 'w5', 10), 1, 'window', 'w5', 25),
}, async (page) => {
  await choose(page, 'Floor 2');
  for (const spot of [p(10.2, 0.1), p(25.2, 0.12)]) assert.deepEqual(await colourAt(page, await toScreen(page, spot)), [255, 255, 255]);
});

appTest('an empty canvas in 3D says what to do', { house: null, reducedMotion: true }, async (page) => {
  await choose(page, '3D');
  await waitForLift(page, 1);
  assert.equal(await page.getByText('Nothing to show in 3D yet. Choose Flat to draw.').isVisible(), true);
  await choose(page, 'Open an example');
  assert.deepEqual(await getHouse(page), exampleHouse());
  assert.equal(await page.locator('.start').isVisible(), false);
  await choose(page, 'Undo');
  await choose(page, 'Flat');
  await waitForLift(page, 0);
  assert.equal(await page.getByText('Drag to draw a wall').isVisible(), true);
});

appTest('adding from 3D, duplicating and removing the fifth floor are undoable', {
  house: createHouse(), reducedMotion: true,
}, async (page) => {
  await choose(page, 'Room');
  await dragPlan(page, p(-10, -9), p(10, 9));
  for (let i = 2; i <= 5; i++) {
    if (i === 5) await lift(page);
    await choose(page, '+ Add floor');
    await waitForLift(page, 0);
    assert.deepEqual(await chosen(page), ['Floor ' + i]);
    await choose(page, 'Duplicate floor');
  }
  const full = await getHouse(page);
  assert.deepEqual(full.floors.map((f) => f.walls.length), [4, 4, 4, 4, 4]);
  await choose(page, 'Remove top floor');
  await choose(page, 'Remove');
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.deepEqual(await chosen(page), ['Floor 4']);
  await choose(page, 'Undo');
  assert.deepEqual(await getHouse(page), full);
  assert.deepEqual(await chosen(page), ['Floor 5']);
  await choose(page, 'Redo');
  assert.deepEqual(await chosen(page), ['Floor 4']);
});

const tower = (count) => {
  let house = addRoom(createHouse(), 0, p(0, 0), p(12, 12));
  for (let i = 1; i < count; i++) house = copyOutsideWalls(addFloor(house), i);
  return house;
};

for (const count of [20, 100]) {
  const house = addWall(tower(count), count - 2, p(3, 3), p(3, 9));
  appTest('the floor menu scrolls and the view fits ' + count + ' floors', {
    house, reducedMotion: true, viewport: { width: 1180, height: 900 },
  }, async (page) => {
    await lift(page);
    const scale = () => page.evaluate(() => window.houseBuilder.view.pixelsPerFoot);
    const whole = await scale();
    let canvas = await page.locator('canvas').boundingBox();
    async function onCanvas(point, height, at = 1) {
      const { x, y } = await toScreen(page, point);
      const screenY = y - height * at * Math.sin(at * 55 * Math.PI / 180) * await scale();
      assert.ok(x >= canvas.x && x < canvas.x + canvas.width, `x=${x}`);
      assert.ok(screenY >= canvas.y && screenY < canvas.y + canvas.height, `y=${screenY}`);
      return { x, y: screenY };
    }
    async function checkBounds(bottom, top) {
      for (const point of [p(0, 0), p(12, 0), p(0, 12), p(12, 12)]) {
        await onCanvas(point, bottom);
        await onCanvas(point, top);
      }
      const edge = await onCanvas(p(-0.25, 12.25), (bottom + top) / 2);
      const [red] = await colourAt(page, edge);
      assert.ok(red < 240, `visible tower edge at ${JSON.stringify(edge)}: ${red}`);
    }
    await button(page, 'All floors').click();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Floor ' + count);
    assert.ok(await page.locator('.floors .menu-panel').evaluate((panel) => panel.scrollTop > 0));
    await page.keyboard.press('Enter');
    await settle(page);
    assert.deepEqual(await page.evaluate(() => window.houseBuilder.shownParts), ['Floor ' + count]);
    assert.ok(await scale() > whole * 3);
    const base = (count - 1) * 10;
    await checkBounds(base - 1, base + 9);
    await setLift(page, 0.1);
    const guide = await onCanvas(p(3, 6.25), base, 0.1);
    const [red] = await colourAt(page, guide);
    assert.ok(red < 244, `Floor ${count} guide at 10% lift: ${red}`);
    await setLift(page, 1);
    await choose(page, 'All floors');
    await settle(page);
    assert.equal(await scale(), whole);
    await checkBounds(0, base + 10);
    await page.evaluate(() => window.houseBuilder.view.turnBy(40, 0));
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 720 });
      await settle(page);
      canvas = await page.locator('canvas').boundingBox();
      await checkBounds(0, base + 10);
    }
    await choose(page, 'Floor ' + count);
    await choose(page, 'All floors');
    await settle(page);
    await checkBounds(0, base + 10);
  });
}

appTest('flat zoom keeps a wide drawing within the paper', {
  house: addRoom(createHouse(), 0, p(-950, 0), p(950, 12)), viewport: { width: 1920, height: 720 },
}, async (page) => {
  const scale = await page.evaluate(() => {
    const { view } = window.houseBuilder;
    view.zoomAt(0.001);
    return view.pixelsPerFoot;
  });
  const canvas = await page.locator('canvas').boundingBox();
  assert.ok(scale >= canvas.width / (2 * LIMITS.reach) - 1e-9);
});

for (const remote of [false, true]) {
  const change = remote ? 'a save in another tab' : 'Remove top floor';
  const count = remote ? 20 : 3;
  // A small remote wing on every lower level supports the isolated top.
  let house = addFloor(tower(count - 1));
  for (let i = 0; i < count; i++) house = addRoom(house, i, p(80, 80), p(92, 92));
  appTest('surviving floors are onscreen after ' + change + ' removes the isolated level', {
    house, reducedMotion: true,
  }, async (page) => {
    await lift(page);
    await choose(page, 'Floor ' + count);
    await settle(page);
    if (remote) {
      const other = await page.context().newPage();
      await other.goto(page.url());
      await other.waitForFunction(() => window.houseBuilder?.view);
      await commit(other, tower(2));
      await other.close();
      await page.waitForFunction(() => window.houseBuilder.house.floors.length === 2);
    } else {
      await choose(page, 'Remove top floor');
      await choose(page, 'Remove');
      await page.locator('dialog').waitFor({ state: 'detached' });
    }
    assert.deepEqual(await chosen(page), ['All floors']);
    await settle(page);
    // Ignore transient notices while comparing the actual rendered floors.
    const picture = () => page.locator('canvas').screenshot({ style: '.notice { visibility: hidden !important; }' });
    const automatic = await picture();
    await choose(page, 'Show the whole house');
    await settle(page);
    const fitted = await picture();
    assert.ok(await differentPixels(page, automatic, fitted) < 60, 'already framed like a manual fit');
    await choose(page, 'Floor 1');
    await settle(page);
    assert.ok(await differentPixels(page, automatic, await picture()) > 1000, 'upper floor was visible');
  });
}
