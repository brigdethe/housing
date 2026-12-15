import assert from 'node:assert/strict';
import { createHouse, pointOnWall } from '../../src/house.js';
import { addOpening, addRoom, addStairs, addWall, copyOutsideWalls } from '../../src/edits.js';
import { exampleHouse } from '../../src/example.js';
import { findRooms } from '../../src/rooms.js';
import {
  appTest, colourAt, differentPixels, dragPlan, getHouse, settle, toScreen, touchInput, waitForLift,
} from './helpers.js';

const SELECTION = [0xb3, 0xd6, 0xf2];
const p = (x, z) => ({ x, z });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const choose = (page, name) => button(page, name).click();
const selection = (page) => page.evaluate(() => window.houseBuilder.selection);
const areas = (house) => findRooms(house.floors[0].walls).map(({ area }) => area);
const openingPoints = ({ floors: [{ walls, openings }] }) =>
  openings.map(({ type, wallId, offset }) => ({ type, ...pointOnWall(walls.find(({ id }) => id === wallId), offset) }));

async function clickPlan(page, point) {
  const { x, y } = await toScreen(page, point);
  await page.mouse.click(x, y);
}
async function hoverPlan(page, point) {
  const { x, y } = await toScreen(page, point);
  await page.mouse.move(x, y);
  await settle(page);
}
// Presses at one plan point and moves to another, without letting go.
async function hold(page, from, to) {
  const end = await toScreen(page, to);
  await hoverPlan(page, from);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await settle(page);
}
// Undoes the only step there should be.
async function undoOnly(page, before) {
  await choose(page, 'Undo');
  assert.deepEqual(await getHouse(page), before);
  assert.equal(await button(page, 'Undo').isEnabled(), false, 'it was one step');
}
const isMarked = async (page, point) => {
  await settle(page);
  return String(await colourAt(page, await toScreen(page, point))) === String(SELECTION);
};

// A 20 x 12 ft room. Its walls run clockwise from the top left corner.
const room = () => addRoom(createHouse(), 0, p(0, 0), p(20, 12));
// With a door in the top wall at x = 5, a window at x = 14 and stairs.
function furnished() {
  let house = room();
  const [top] = house.floors[0].walls;
  house = addOpening(house, 0, 'door', top.id, 5);
  house = addOpening(house, 0, 'window', top.id, 14);
  return addStairs(house, p(16, 8.5));
}
const TABLET = { viewport: { width: 820, height: 1180 }, touch: true };

appTest('a door and a window are previewed, placed, and a second door slides beside the first', { house: room() }, async (page) => {
  const before = await getHouse(page);
  await choose(page, 'Door');
  await hoverPlan(page, p(8, 6));
  assert.equal(await isMarked(page, p(8, 0)), false);
  await hoverPlan(page, p(8, 0));
  // The door opens downwards from its hinge at x = 6.5.
  assert.ok(await isMarked(page, p(7.3, 1)));
  assert.deepEqual(await getHouse(page), before);
  await clickPlan(page, p(8, 0));
  assert.deepEqual(openingPoints(await getHouse(page)), [{ type: 'door', ...p(8, 0) }]);
  await undoOnly(page, before);
  await choose(page, 'Redo');

  await clickPlan(page, p(8, 0));
  assert.deepEqual(openingPoints(await getHouse(page)).map(({ x }) => x), [8, 5]);
  await choose(page, 'Window');
  await clickPlan(page, p(20, 6));
  assert.deepEqual(openingPoints(await getHouse(page))[2], { type: 'window', ...p(20, 6) });
  assert.equal(await button(page, 'Window').getAttribute('aria-pressed'), 'true', 'the tool stays chosen');
});

appTest('dragging a wall shows the result, keeps the room closed and is one step', { house: room() }, async (page) => {
  await choose(page, 'Select');
  const before = await getHouse(page);
  await hold(page, p(20, 4), p(22, 5));
  assert.deepEqual(await getHouse(page), before, 'nothing changes yet');
  assert.ok(await isMarked(page, p(22, 4)), 'the wall shows where it would go');
  assert.deepEqual(await colourAt(page, await toScreen(page, p(21, 0))), [0x17, 0x17, 0x17], 'the next wall stretches');
  assert.notDeepEqual(await colourAt(page, await toScreen(page, p(20, 4))), [0x17, 0x17, 0x17], 'it has left its old place');
  assert.equal(await button(page, 'Delete').isVisible(), false);
  await page.mouse.up();
  assert.deepEqual(areas(await getHouse(page)), [22 * 12]);
  assert.equal(await button(page, 'Delete').isVisible(), true);
  await undoOnly(page, before);
  assert.deepEqual(areas(await getHouse(page)), [20 * 12]);
});

appTest('a wall end is dragged with its length showing', { house: addWall(createHouse(), 0, p(0, 0), p(10, 0)) }, async (page) => {
  await choose(page, 'Select');
  await hold(page, p(10, 0), p(14, 0.1));
  assert.deepEqual(await page.locator('.length:visible').allTextContents(), [`14' 0"`]);
  await page.mouse.up();
  assert.deepEqual((await getHouse(page)).floors[0].walls.map(({ a, b }) => [a, b]), [[p(0, 0), p(14, 0)]]);
});

appTest('erasing a wall takes its door along, and one Undo brings both back', { house: furnished() }, async (page) => {
  const before = await getHouse(page);
  await choose(page, 'Erase');
  await hoverPlan(page, p(9, 0));
  for (const at of [p(9, 0), p(4.3, 1)]) assert.ok(await isMarked(page, at), 'both are marked first');
  await clickPlan(page, p(9, 0));
  const { walls, openings } = (await getHouse(page)).floors[0];
  assert.deepEqual([walls.length, openings.length], [3, 0]);
  await undoOnly(page, before);
});

appTest('stairs are placed and turned, a door is flipped, and the keyboard deletes', { house: furnished() }, async (page) => {
  await choose(page, 'Stairs');
  await clickPlan(page, p(10.1, 6.2));
  const stairs = async () => (await getHouse(page)).stairs;
  assert.deepEqual((await stairs()).map(({ x, z, turn }) => [x, z, turn]), [[16, 8.5, 0], [10, 6, 0]]);

  await choose(page, 'Select');
  await clickPlan(page, p(10, 6));
  assert.equal(await button(page, 'Flip').isVisible(), false);
  await choose(page, 'Rotate');
  assert.deepEqual((await stairs())[1], { ...(await stairs())[1], x: 10, z: 6, turn: 1 });
  // Rotate is still there, for the next quarter turn.
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Rotate');
  await page.keyboard.press('Enter');
  assert.equal((await stairs())[1].turn, 2);
  await page.keyboard.press('Delete');
  assert.equal((await stairs()).length, 1);
  assert.equal(await selection(page), null);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Select', 'the focus moves to the tool');

  await clickPlan(page, p(5, 0));
  assert.equal(await button(page, 'Rotate').isVisible(), false);
  const isFlipped = async () => (await getHouse(page)).floors[0].openings.find(({ type }) => type === 'door')?.flip;
  assert.equal(await isFlipped(), false);
  await choose(page, 'Flip');
  assert.equal(await isFlipped(), true);
  await page.keyboard.press('Backspace');
  assert.equal(await isFlipped(), undefined);
  assert.equal((await getHouse(page)).floors[0].openings.length, 1);
});

appTest('the example can be opened with Stairs chosen', { house: null }, async (page) => {
  await choose(page, 'Stairs');
  const example = button(page, 'Open an example');
  const { x, y, width, height } = await example.boundingBox();
  await page.mouse.move(x + width / 2 - 200, y + height / 2);
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 10 });
  await settle(page);
  assert.equal(await example.isVisible(), true);
  // While stairs are being placed it makes room.
  await page.mouse.move(x + width / 2 - 200, y + height / 2);
  await page.mouse.down();
  await settle(page);
  assert.equal(await example.isVisible(), false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.mouse.click(x + width / 2, y + height / 2);
  assert.deepEqual(await getHouse(page), exampleHouse());
});

appTest('a finger on a wall beside stairs erases the wall', { house: addStairs(exampleHouse(), p(2, 17)), ...TABLET }, async (page) => {
  const touch = await touchInput(page);
  const before = await getHouse(page);
  await choose(page, 'Erase');
  for (const x of [-0.2, 0, 0.2]) {
    await touch('touchStart', Object.values(await toScreen(page, p(x, 18))));
    await touch('touchEnd');
    const { floors, stairs } = await getHouse(page);
    assert.deepEqual([floors[0].walls.length, stairs.length], [before.floors[0].walls.length - 1, 1], `${x}`);
    await undoOnly(page, before);
  }
});

appTest('Delete leaves typing alone and does nothing in 3D', { house: furnished() }, async (page) => {
  await choose(page, 'Select');
  await clickPlan(page, p(20, 3));
  const before = await getHouse(page);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<input id="name" value="ab">'));
  await page.locator('#name').focus();
  for (const key of ['Backspace', 'Delete']) await page.keyboard.press(key);
  assert.deepEqual(await getHouse(page), before);
  await page.evaluate(() => document.querySelector('#name').remove());
  const marks = page.locator('.overlay > :visible');
  assert.equal(await page.locator('.handle:visible').count(), 2);
  await page.evaluate(() => window.houseBuilder.view.setLift(0.4));
  await settle(page);
  assert.equal(await marks.count(), 0, 'no marks on the way up');
  await choose(page, '3D');
  await waitForLift(page, 1);
  assert.equal(await marks.count(), 0, 'no marks in 3D');
  await page.mouse.move(640, 400);
  await settle(page);
  assert.equal(await marks.count(), 0);
  // The light blue on the wall goes too.
  const shot = await page.locator('canvas').screenshot();
  const blue = await page.evaluate(async ([data, [r, g, bl]]) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const paint = new OffscreenCanvas(image.width, image.height).getContext('2d');
    paint.drawImage(image, 0, 0);
    const { data: all } = paint.getImageData(0, 0, image.width, image.height);
    let count = 0;
    for (let i = 0; i < all.length; i += 4) if (all[i] === r && all[i + 1] === g && all[i + 2] === bl) count += 1;
    return count;
  }, [shot.toString('base64'), SELECTION]);
  assert.equal(blue, 0);
  assert.equal(await page.locator('.actions').isVisible(), false);
  await page.keyboard.press('Delete');
  assert.deepEqual(await getHouse(page), before);
  await choose(page, 'Flat');
  await waitForLift(page, 0);
  assert.equal(await page.locator('.actions').isVisible(), true);
  const centres = await page.locator('.handle:visible').evaluateAll((all) => all.map((one) => {
    const { x, y, width, height } = one.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  }));
  const ends = await Promise.all([p(20, 0), p(20, 12)].map((end) => toScreen(page, end)));
  assert.equal(centres.length, 2);
  centres.forEach(({ x, y }, i) => assert.ok(Math.hypot(x - ends[i].x, y - ends[i].y) < 1, 'the handles are back on the ends'));
  await page.keyboard.press('Delete');
  assert.notDeepEqual(await getHouse(page), before);
});

appTest('a door is dragged along its wall and onto another', { house: furnished() }, async (page) => {
  await choose(page, 'Select');
  await dragPlan(page, p(5, 0), p(8, 0.1));
  assert.deepEqual(openingPoints(await getHouse(page))[0], { type: 'door', ...p(8, 0) });
  await hold(page, p(8, 0), p(0, 7));
  assert.ok(await isMarked(page, p(0.8, 7.5)), 'it shows on the other wall');
  await page.mouse.up();
  assert.deepEqual(openingPoints(await getHouse(page))[0], { type: 'door', ...p(0, 7) });
  assert.equal((await selection(page)).kind, 'opening');
  await choose(page, 'Undo');
  assert.deepEqual(openingPoints(await getHouse(page))[0], { type: 'door', ...p(8, 0) });
  assert.equal((await selection(page)).kind, 'opening', 'it is still the same door');
});

appTest('Escape during any drag puts the part back and makes no step', { house: furnished() }, async (page) => {
  const before = await getHouse(page);
  for (const [tool, from, to] of [
    ['Select', p(20, 4), p(24, 4)], ['Select', p(20, 12), p(24, 14)], ['Select', p(5, 0), p(8, 0)], ['Select', p(16, 8), p(10, 6)],
    ['Door', p(9, 0), p(9, 0.1)], ['Window', p(20, 6), p(20, 7)], ['Stairs', p(5, 6), p(6, 6)], ['Erase', p(9, 0), p(9.2, 0)],
  ]) {
    await choose(page, tool);
    await hold(page, from, to);
    await page.keyboard.press('Escape');
    await settle(page);
    assert.equal(await page.locator('.landing:visible, .length:visible').count(), 0);
    assert.deepEqual(await colourAt(page, await toScreen(page, p(20, 4))), [0x17, 0x17, 0x17], 'the wall is back');
    await page.mouse.up();
    assert.deepEqual(await getHouse(page), before, tool);
    assert.equal(await selection(page), null);
    assert.equal(await button(page, 'Undo').isEnabled(), false);
  }
});

appTest('the selection goes with its part, and with another tool, floor, click or Escape', { house: room() }, async (page) => {
  await choose(page, 'Stairs');
  await clickPlan(page, p(5, 6));
  await choose(page, 'Select');
  const ends = {
    Undo: async () => { await page.keyboard.press('Control+z'); },
    Escape: () => page.keyboard.press('Escape'),
    'another tool': () => choose(page, 'Wall'),
    'another floor': () => page.evaluate(() => { window.houseBuilder.setFloor(1); window.houseBuilder.setFloor(0); }),
    'empty space': () => clickPlan(page, p(10, 6)),
  };
  for (const [name, end] of Object.entries(ends)) {
    await choose(page, 'Select');
    await clickPlan(page, p(5, 6));
    assert.equal((await selection(page))?.kind, 'stairs', name);
    assert.ok(await isMarked(page, p(6, 6.1)), name);
    await end();
    assert.equal(await selection(page), null, name);
    assert.equal(await page.locator('.actions').isVisible(), false, name);
    assert.equal(await isMarked(page, p(6, 6.1)), false, name);
    if (name === 'Undo') {
      await page.keyboard.press('Control+Shift+z');
      assert.equal(await selection(page), null);
    }
  }
});

appTest('fingers place, erase and select', { house: room(), ...TABLET }, async (page) => {
  const touch = await touchInput(page);
  const at = async (point) => Object.values(await toScreen(page, point));
  const before = await getHouse(page);
  await choose(page, 'Door');
  await touch('touchStart', await at(p(5, 0)));
  assert.ok(await isMarked(page, p(4.3, 1)), 'pressing shows the door');
  await touch('touchMove', await at(p(12, 0.3)));
  assert.ok(await isMarked(page, p(11.3, 1)), 'it follows the finger');
  // A second finger places nothing.
  await touch('touchStart', await at(p(12, 0.3)), await at(p(15, 20)));
  await touch('touchEnd');
  assert.deepEqual(await getHouse(page), before);

  await touch('touchStart', await at(p(5, 0)));
  await touch('touchMove', await at(p(12, 0.3)));
  await touch('touchCancel');
  assert.deepEqual(await getHouse(page), before);

  await touch('touchStart', await at(p(5, 0)));
  await touch('touchMove', await at(p(12, 0.3)));
  await touch('touchEnd');
  assert.deepEqual(openingPoints(await getHouse(page)), [{ type: 'door', ...p(12, 0) }]);

  await choose(page, 'Erase');
  await touch('touchStart', await at(p(12, 0)));
  assert.ok(await isMarked(page, p(11.3, 1)), 'pressing marks what goes');
  assert.equal((await getHouse(page)).floors[0].openings.length, 1);
  await touch('touchEnd');
  assert.deepEqual((await getHouse(page)).floors[0].openings, []);
  assert.equal((await getHouse(page)).floors[0].walls.length, 4);

  await choose(page, 'Select');
  const [x, y] = await at(p(20, 6));
  await touch('touchStart', [x, y]);
  await touch('touchMove', [x - 6, y + 3]);
  await touch('touchEnd');
  assert.equal((await selection(page)).kind, 'wall');
  assert.deepEqual(areas(await getHouse(page)), [240], 'a wobble moves nothing');
  await button(page, 'Delete').tap();
  assert.equal((await getHouse(page)).floors[0].walls.length, 3);
});

appTest('on Floor 2 stairs show as an outline and cannot be placed', { house: copyOutsideWalls(furnished()) }, async (page) => {
  await choose(page, 'Stairs');
  await page.evaluate(() => window.houseBuilder.setFloor(1));
  const stairs = button(page, 'Stairs');
  assert.equal(await stairs.isDisabled(), true);
  assert.equal(await stairs.getAttribute('title'), 'Stairs start on Floor 1');
  assert.equal(await button(page, 'Wall').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Stairs', 'the keyboard keeps its place');
  await choose(page, 'Select');
  await clickPlan(page, p(16, 8));
  assert.equal(await selection(page), null, 'they belong to Floor 1');
  await clickPlan(page, p(9, 0));
  assert.deepEqual([(await selection(page)).kind, (await selection(page)).floor], ['wall', 1]);
  await page.keyboard.press('Delete');
  const { floors } = await getHouse(page);
  assert.deepEqual(floors.map(({ walls }) => walls.length), [4, 3]);
  await page.evaluate(() => window.houseBuilder.setFloor(0));
  assert.equal(await stairs.isEnabled(), true);
  assert.equal(await stairs.getAttribute('title'), 'Stairs');
});

appTest('choosing any editing tool in 3D goes back to flat', { house: room(), reducedMotion: true }, async (page) => {
  for (const name of ['Select', 'Wall', 'Room', 'Door', 'Window', 'Stairs', 'Erase']) {
    await choose(page, '3D');
    await waitForLift(page, 1);
    await choose(page, name);
    await waitForLift(page, 0);
  }
});

appTest('parts placed flat stand in the 3D house', { house: room() }, async (page) => {
  // How many pixels of the 3D house differ from white.
  const ink = async () => {
    await choose(page, '3D');
    await waitForLift(page, 1);
    const shot = (await page.locator('canvas').screenshot()).toString('base64');
    const count = await page.evaluate(async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const paint = new OffscreenCanvas(image.width, image.height).getContext('2d');
      paint.drawImage(image, 0, 0);
      return paint.getImageData(0, 0, image.width, image.height).data.filter((value, i) => i % 4 === 0 && value < 128).length;
    }, shot);
    await choose(page, 'Flat');
    await waitForLift(page, 0);
    return count;
  };
  let last = await ink();
  for (const [tool, point] of [['Door', p(5, 12)], ['Window', p(14, 12)], ['Stairs', p(14, 6)]]) {
    await choose(page, tool);
    await clickPlan(page, point);
    // Its dark text would count as well.
    assert.equal(await page.locator('.notice').count(), 0, `${tool}: no notice`);
    const now = await ink();
    assert.ok(now > last + 100, `${tool}: ${last} to ${now}`);
    last = now;
  }
});

for (const [name, viewport] of [['a computer', { width: 1280, height: 800 }], ['a tablet', { width: 820, height: 1180 }], ['a phone', { width: 375, height: 812 }]]) {
  appTest(`the selection's buttons stay beside it and on screen on ${name}`, { house: addStairs(exampleHouse(), p(10, 12)), viewport }, async (page) => {
    await choose(page, 'Select');
    const canvas = await page.locator('canvas').boundingBox();
    const check = async (label, [from, to]) => {
      await settle(page);
      const [a, b] = [await toScreen(page, from), await toScreen(page, to)];
      const bar = await page.locator('.actions').boundingBox();
      assert.ok(bar.x >= canvas.x && bar.y >= canvas.y && bar.x + bar.width <= canvas.x + canvas.width
        && bar.y + bar.height <= canvas.y + canvas.height, `${label}: on screen`);
      const isCovered = bar.x < Math.max(a.x, b.x) && bar.x + bar.width > Math.min(a.x, b.x)
        && bar.y < Math.max(a.y, b.y) && bar.y + bar.height > Math.min(a.y, b.y);
      assert.equal(isCovered, false, `${label}: beside the part`);
      for (const box of await page.locator('.actions button:visible').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()))) {
        assert.ok(box.width >= 44 && box.height >= 44, label);
      }
    };
    for (const [label, at, box] of [
      ['door', p(14, 24), [p(12.5, 21), p(15.5, 24.25)]], ['window', p(28, 0), [p(26, -0.25), p(30, 0.25)]],
      ['stairs', p(10, 12), [p(8.5, 5.75), p(11.5, 18.25)]], ['wall', p(0, 4), [p(-0.25, 0), p(0.25, 24)]],
    ]) {
      await choose(page, 'Show the whole house');
      await clickPlan(page, at);
      assert.ok(await selection(page), label);
      await check(label, box);
      const before = await page.locator('.actions').boundingBox();
      await page.evaluate(() => window.houseBuilder.view.panBy(40, 25));
      await check(`${label} after panning`, box);
      const after = await page.locator('.actions').boundingBox();
      assert.ok(Math.hypot(after.x - before.x, after.y - before.y) > 20, `${label}: they follow`);
      await page.evaluate(() => window.houseBuilder.view.zoomAt(1.5));
      await check(`${label} after zooming`, box);
    }
  });
}

// 6 x 7 rooms of 10 ft, which is 97 walls, with 30 doors.
function largeHouse() {
  let house = createHouse();
  for (let i = 0; i <= 6; i += 1) house = addWall(house, 0, p(i * 10, 0), p(i * 10, 70));
  for (let i = 0; i <= 7; i += 1) house = addWall(house, 0, p(0, i * 10), p(60, i * 10));
  for (const { id } of house.floors[0].walls.slice(0, 30)) house = addOpening(house, 0, 'door', id, 5);
  return house;
}

appTest('moving a wall of a large house stays smooth and leaves the 3D model alone', { house: largeHouse() }, async (page) => {
  await choose(page, 'Select');
  // Between a door and the wall's end.
  await hold(page, p(30, 38.2), p(30.6, 38.2));
  await page.evaluate(() => {
    window.frames = [];
    window.rebuilt = 0;
    const { view } = window.houseBuilder;
    const { setModel } = view;
    view.setModel = (...values) => { window.rebuilt += 1; setModel(...values); };
    const tick = (now) => { window.frames.push(now); window.ticking = requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  for (let i = 0; i <= 100; i += 1) {
    const { x, y } = await toScreen(page, p(30 + 4 * Math.sin(i / 8), 38.2));
    await page.mouse.move(x, y);
  }
  const { frames, rebuilt } = await page.evaluate(() => {
    cancelAnimationFrame(window.ticking);
    return { frames: window.frames, rebuilt: window.rebuilt };
  });
  const gaps = frames.slice(1).map((time, i) => time - frames[i]).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  assert.equal(rebuilt, 0);
  // Generous, because other programs share the computer with this test.
  assert.ok(median < 25, `${median} ms`);
  const end = await toScreen(page, p(32, 38.2));
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.rebuilt), 1, 'only letting go builds the model');
  assert.equal((await selection(page)).kind, 'wall');
});

appTest('a door put beside a wall says where doors go, until one is placed', { house: room(), ...TABLET }, async (page) => {
  const tapPlan = async (point) => {
    const { x, y } = await toScreen(page, point);
    await page.touchscreen.tap(x, y);
  };
  const message = page.getByRole('status').getByText('Doors go in walls. Pick a spot on a wall.');
  const [{ walls: [wall] }] = (await getHouse(page)).floors;
  const middle = pointOnWall(wall, 6);
  await button(page, 'Door').tap();
  await tapPlan(p(middle.x + 5, middle.z + 5));
  assert.equal(await message.isVisible(), true);
  await tapPlan(middle);
  assert.equal((await getHouse(page)).floors[0].openings.length, 1);
  assert.equal(await message.count(), 0);
});

appTest("a selected wall's handles stay behind the zoom buttons", { house: addWall(createHouse(), 0, p(0, 0), p(10, 0)) }, async (page) => {
  await button(page, 'Select').click();
  const zoom = await page.locator('.zoom').boundingBox();
  const end = await toScreen(page, p(10, 0));
  await page.evaluate(([dx, dy]) => window.houseBuilder.view.panBy(dx, dy),
    [zoom.x + zoom.width / 2 - end.x, zoom.y + zoom.height / 2 - end.y]);
  await settle(page);
  const inside = { x: zoom.x + 4, y: zoom.y + 4, width: zoom.width - 8, height: zoom.height - 8 };
  const before = await page.screenshot({ clip: inside });
  const middle = await toScreen(page, p(5, 0));
  await page.mouse.click(middle.x, middle.y);
  await settle(page);
  assert.equal(await page.locator('.handle:visible').count(), 2);
  assert.equal(await differentPixels(page, before, await page.screenshot({ clip: inside })), 0);
});
