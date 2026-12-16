import { Group, Mesh } from 'three';
import { SHAPES, createCut } from './cut.js';
import { add, addButton, addIconButton } from './elements.js';
import { ceilingOf, heightLimits, setWallHeights, wallHeights } from './heights.js';
import { SIZES, WALL_HEIGHTS, elevations, pointOnWall, unit, wallLength } from './house.js';
import { fromRings, raise } from './model/shapes.js';
import { fittedWalls } from './model/wall-plan.js';
import { inside, spaces } from './spaces.js';
import { isStraight, nearestOnLine } from './walls.js';

// Changing wall heights in 3D. A tap picks a wall, or all walls of the room whose floor was
// tapped. The handle on top follows the pointer up and down, and the house with it. Letting go
// makes it one step.

const LOW = 3.5;
// Full holds on to the handle this far, in feet, because most walls belong there.
const CATCH = 0.3;
// How far past its limit a pull goes before the reason shows.
const PAST = 0.4;
const { step: STEP } = WALL_HEIGHTS;

const middleOf = (wall) => pointOnWall(wall, wallLength(wall) / 2);
const feet = (value) => `${Number(value.toFixed(2))} ft`;

// The wall a point on the 3D house belongs to. At a corner that is the one whose face it is on.
export function wallAt(data, { x, y, z }, normal, heights) {
  const reach = (data.wallThickness ?? SIZES.wallThickness) + 0.1;
  let best = null;
  for (const wall of data.walls) {
    const { gap } = nearestOnLine({ x, z }, wall.a, wall.b);
    if (gap > reach || heights.get(wall.id) < y - 0.05) continue;
    const along = unit(wall.a, wall.b);
    const score = gap - Math.abs(normal.x * along.z - normal.z * along.x) * 0.3;
    if (!best || score < best.score) best = { wall, score };
  }
  return best?.wall ?? null;
}

// `preview` shows a house without making it a step, and `commit` makes it one.
export function createPull({ ui, view, state, preview, commit }) {
  // What is picked: a floor, its walls and the one that carries the handle.
  let picked = null;
  let drag = null;
  // Holes in walls have a handle and a panel of their own, instead of the ones here.
  const cut = createCut({ ui, view, state, preview, commit });

  const layer = add(ui.paper, 'div', 'pull', { hidden: true });
  const handle = add(layer, 'div', 'pull-handle', { tabIndex: 0 });
  handle.setAttribute('role', 'slider');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v16M6 6l4-4 4 4M6 14l4 4 4-4"/></svg>';
  const label = add(handle, 'span', '');

  const panel = add(ui.paper, 'section', 'pull-panel island', { hidden: true });
  const title = add(panel, 'span', 'pull-title');
  const entry = add(panel, 'label', 'pull-entry');
  const number = add(entry, 'input', '', { type: 'number', step: 'any', inputMode: 'decimal' });
  entry.append('ft');
  const choices = [['Low', () => LOW], ['Half', (ceiling) => Math.round(ceiling / 2 / STEP) * STEP], ['Full', (ceiling) => ceiling]]
    .map(([name, height]) => ({ height, button: addButton(panel, 'pull-choice', () => set(height(ceiling())), { textContent: name }) }));
  const cutButton = addButton(panel, 'pull-choice cut-out', () => showShapes(shapes.hidden), { textContent: 'Cut out' });
  addIconButton(panel, 'close', 'Done', close);
  const shapes = add(panel, 'div', 'cut-row cut-shapes', { hidden: true });
  for (const { type, name, icon } of SHAPES) {
    const button = addButton(shapes, 'pull-choice cut-shape', () => cutOut(type));
    button.innerHTML = icon;
    add(button, 'span', '', { textContent: name });
  }
  const reason = add(panel, 'p', 'pull-reason');
  reason.setAttribute('role', 'status');
  ui.controls.push(layer, panel);

  const shownHouse = () => drag?.house ?? state.house;
  const ceiling = () => ceilingOf(state.house.floors[picked.floor]);
  const wallsOf = (house) => {
    const { walls } = house.floors[picked.floor];
    // Walls that now match their neighbour in line have become one with it.
    return picked.walls.map((old) => walls.find(({ id }) => id === old.id)
      ?? walls.find(({ a, b }) => isStraight(middleOf(old), a, b))).filter(Boolean);
  };
  const heightIn = (house) => wallHeights(house)[picked.floor].get(wallsOf(house)[0]?.id);

  // Where all picked walls can go together, and why no further.
  function limits() {
    const all = picked.walls.map(({ id }) => heightLimits(state.house, picked.floor, id));
    const lowest = all.reduce((p, q) => (q.min < p.min ? q : p));
    const highest = all.reduce((p, q) => (q.max > p.max ? q : p));
    return { min: lowest.min, minReason: lowest.minReason, max: highest.max, maxReason: highest.maxReason };
  }
  const changed = (height) => setWallHeights(state.house, picked.floor, picked.walls.map(({ id }) => id), height);

  function explain(height) {
    const { min, max, minReason, maxReason } = limits();
    reason.textContent = height < min - PAST ? minReason : height > max + PAST ? maxReason : '';
    layer.classList.toggle('is-held', reason.textContent !== '');
  }

  function highlight() {
    if (!picked) return cut.isOpen ? undefined : view.setHighlight(null);
    const house = shownHouse();
    const data = house.floors[picked.floor];
    const base = elevations(house)[picked.floor];
    const pieces = fittedWalls(data.walls, data.wallThickness);
    const group = new Group();
    for (const wall of wallsOf(house)) {
      const shape = fromRings([pieces[data.walls.indexOf(wall)]]);
      group.add(new Mesh(raise(shape, base, base + wallHeights(house)[picked.floor].get(wall.id))));
    }
    view.setHighlight(group, picked.floor);
  }

  function place() {
    if (!picked) return;
    const house = shownHouse();
    const [wall] = wallsOf(house);
    if (!wall) return;
    const { x, z } = middleOf(wall);
    const at = view.toScreen({ x, y: elevations(house)[picked.floor] + heightIn(house), z }, picked.floor);
    handle.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -100%)`;
  }

  function show() {
    layer.hidden = panel.hidden = !picked;
    highlight();
    if (!picked) return;
    const height = heightIn(shownHouse());
    const { min, max } = limits();
    label.textContent = feet(height);
    cutButton.hidden = picked.isRoom;
    title.textContent = picked.isRoom ? 'Room walls' : 'Wall height';
    handle.setAttribute('aria-label', picked.isRoom ? 'Height of the room’s walls' : 'Wall height');
    for (const [name, value] of [['now', height], ['min', min], ['max', max]]) handle.setAttribute(`aria-value${name}`, value);
    handle.setAttribute('aria-valuetext', height === ceiling() ? `${feet(height)}, full height` : feet(height));
    number.setAttribute('aria-label', 'Height in feet');
    if (document.activeElement !== number || drag) number.value = Number(height.toFixed(2));
    for (const choice of choices) choice.button.setAttribute('aria-pressed', choice.height(ceiling()) === height);
    place();
  }

  function showShapes(isOpen) {
    shapes.hidden = !isOpen;
    cutButton.setAttribute('aria-expanded', isOpen);
  }

  function cutOut(type) {
    const { floor, walls: [wall], along } = picked;
    if (cut.start(floor, wall, type, along)) {
      if (cut.isOpen) close();
    } else reason.textContent = 'This wall has no room for a hole.';
  }

  // Makes a house one step. A wall that grew past the top of the screen is brought back.
  function keep(house) {
    commit(house);
    if (!picked || state.house !== house) return;
    const y = elevations(house)[picked.floor] + heightIn(house);
    const ends = wallsOf(house).flatMap(({ a, b }) => [a, b]);
    if (ends.some(({ x, z }) => view.toScreen({ x, y, z }, picked.floor).y < 0)) view.refit();
  }

  function set(height) {
    drag = null;
    explain(height);
    const next = changed(height);
    if (next !== state.house) keep(next);
    show();
  }

  function close() {
    cancel();
    showShapes(false);
    if (!picked) return;
    const hadFocus = layer.contains(document.activeElement) || panel.contains(document.activeElement);
    picked = null;
    reason.textContent = '';
    show();
    if (hadFocus) ui.studio.solid.focus({ preventScroll: true });
  }

  // Puts the house back as it was before the pull.
  function cancel() {
    if (!drag) return false;
    const { house } = drag;
    drag = null;
    if (house !== state.house) preview(state.house);
    show();
    return true;
  }

  // The house became another one. What was picked stays if its walls are still there.
  function refresh() {
    drag = null;
    if (!picked) return;
    const data = state.house.floors[picked.floor];
    const walls = data ? [...new Set(wallsOf(state.house))] : [];
    if (!walls.length) close();
    else {
      picked = { ...picked, walls };
      show();
    }
  }

  // Picks what is under a tap. Returns whether there was anything.
  function pick(clientX, clientY) {
    const hit = view.hitModel(clientX, clientY);
    const data = hit && state.house.floors[hit.floor];
    reason.textContent = '';
    layer.classList.remove('is-held');
    picked = null;
    showShapes(false);
    cut.close();
    if (data && hit.openingId) {
      show();
      cut.open(hit.floor, hit.openingId);
      return true;
    }
    if (data) {
      const heights = wallHeights(state.house)[hit.floor];
      const y = hit.point.y - elevations(state.house)[hit.floor];
      const wall = data.walls.find(({ id }) => id === hit.wallId) ?? (hit.isWall ? wallAt(data, { ...hit.point, y }, hit.normal, heights) : null);
      if (wall) picked = { floor: hit.floor, walls: [wall], isRoom: false, along: nearestOnLine(hit.point, wall.a, wall.b).along };
      else if (!hit.isWall && hit.normal.y > 0.9) {
        const room = spaces(data).find((space) => inside(space, hit.point));
        const gap = ({ a, b }) => nearestOnLine(hit.point, a, b).gap;
        // The nearest wall carries the handle.
        const walls = data.walls.filter(({ id }) => room?.wallIds.includes(id)).sort((p, q) => gap(p) - gap(q));
        if (walls.length) picked = { floor: hit.floor, walls, isRoom: true };
      }
    }
    show();
    return picked !== null;
  }

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
    drag = { pointerId: event.pointerId, y: event.clientY, from: heightIn(state.house), house: state.house };
  });
  handle.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    const raw = drag.from + (drag.y - event.clientY) * view.feetPerPixelUp;
    const full = ceiling();
    const next = changed(Math.abs(raw - full) < CATCH ? full : raw);
    explain(raw);
    // Back at the start there is nothing to change.
    const before = wallHeights(drag.house)[picked.floor];
    const after = wallHeights(next)[picked.floor];
    if (next === drag.house || (before.size === after.size && [...after].every(([id, height]) => before.get(id) === height))) return;
    drag.house = next;
    preview(next);
    show();
  });
  handle.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    const { house } = drag;
    if (house === state.house) {
      cancel();
      return;
    }
    keep(house);
    // Refused, for example by a full house file.
    if (state.house !== house && drag) cancel();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    handle.addEventListener(type, (event) => { if (event.pointerId === drag?.pointerId) cancel(); });
  }
  handle.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { min, max } = limits();
    const now = heightIn(state.house);
    const to = { ArrowUp: now + STEP, ArrowRight: now + STEP, ArrowDown: now - STEP, ArrowLeft: now - STEP,
      PageUp: now + 2, PageDown: now - 2, Home: min, End: max }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    set(to);
    // One key step is already past the limit.
    if (to < min || to > max) explain(to < min ? min - 1 : max + 1);
  });
  number.addEventListener('change', () => {
    const value = number.valueAsNumber;
    if (Number.isFinite(value)) set(value);
    if (picked) number.value = Number(heightIn(state.house).toFixed(2));
  });
  number.addEventListener('keydown', (event) => { if (event.key === 'Enter') number.blur(); });

  return {
    pick,
    place() {
      place();
      cut.place();
    },
    refresh() {
      refresh();
      cut.refresh();
    },
    close() {
      close();
      cut.close();
    },
    cancel: () => cancel() || cut.cancel(),
    // Deletes the picked hole. Walls are only deleted in Plan.
    erase() {
      if (!cut.isOpen) return false;
      cut.erase();
      return true;
    },
  };
}
