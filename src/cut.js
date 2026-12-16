import { Group, Mesh } from 'three';
import { addCutout, changeCutout, cutoutCap } from './cutouts.js';
import { removePart } from './edits.js';
import { add, addButton, addIconButton } from './elements.js';
import { CUTOUTS, SIZES, SMALLEST_CUTOUT, elevations, isCutout, pointOnWall, sizeOf, unit, wallLength } from './house.js';
import { cutoutFace } from './model/cutout-shape.js';
import { nearestOnLine } from './walls.js';

// Holes in walls, in 3D. The hole itself is dragged along and up its wall, and the dots on its
// edges resize it. As in pull.js, the house changes along, and letting go makes it one step.

const STEP = SIZES.grid;
// The middle of the wall and of openings above and below hold on to a hole this far, in feet.
const CATCH = 0.4;
// The dots stay this far from the middle of a small hole, in pixels, to leave room for a finger.
const REACH = 34;
const NAMES = { arch: 'Arch', circle: 'Circle', rectangle: 'Rectangle' };
const ICONS = {
  arch: 'M5 17V9a5 5 0 0 1 10 0v8z', circle: 'M10 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12z', rectangle: 'M4 5h12v10H4z',
};
const icon = (path) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${path}"/></svg>`;
const round = (value) => Math.round(value / STEP) * STEP;
const short = (value) => Number(value.toFixed(2));

export function createCut({ ui, view, state, preview, commit }) {
  let picked = null;
  let drag = null;

  const layer = add(ui.paper, 'div', 'pull cut', { hidden: true });
  const body = add(layer, 'div', 'cut-body', { tabIndex: 0 });
  body.setAttribute('role', 'group');
  body.innerHTML = icon('M10 2v16M2 10h16M8 4l2-2 2 2M8 16l2 2 2-2M4 8l-2 2 2 2M16 8l2 2-2 2');
  // Each dot changes one side. `x` is along the wall and `y` up.
  const dots = [[-1, 0], [1, 0], [0, 1], [0, -1]].map(([x, y]) => {
    const dot = add(layer, 'div', `cut-dot ${x ? 'across' : 'upright'}`);
    dot.setAttribute('aria-hidden', 'true');
    return { dot, x, y };
  });

  const panel = add(ui.paper, 'section', 'pull-panel cut-panel island', { hidden: true });
  panel.setAttribute('aria-label', 'Cutout');
  const shapes = add(panel, 'div', 'cut-row');
  const choices = Object.keys(CUTOUTS).map((type) => {
    const button = addButton(shapes, 'pull-choice cut-shape', () => set({ type }), { title: NAMES[type] });
    button.setAttribute('aria-label', NAMES[type]);
    button.innerHTML = icon(ICONS[type]);
    return { type, button };
  });
  addIconButton(shapes, 'delete', 'Delete cutout', () => erase());
  addIconButton(shapes, 'close', 'Done', close);
  const sizes = add(panel, 'div', 'cut-row');
  const fields = [['width', 'Wide', 'Width in feet'], ['height', 'High', 'Height in feet'], ['sill', 'Up', 'Distance from the floor in feet']]
    .map(([key, text, name]) => {
      const entry = add(sizes, 'label', 'pull-entry');
      const caption = add(entry, 'span', 'pull-title', { textContent: text });
      const input = add(entry, 'input', '', { type: 'number', step: 'any', inputMode: 'decimal' });
      input.setAttribute('aria-label', name);
      input.addEventListener('change', () => {
        if (Number.isFinite(input.valueAsNumber)) set({ [key]: input.valueAsNumber });
        if (picked) input.value = short(holeIn(state.house)[key]);
      });
      input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
      return { key, input, entry, caption };
    });
  ui.controls.push(layer, panel);

  const holeIn = (house) => house.floors[picked.floor]?.openings.find(({ id }) => id === picked.id);
  const wallIn = (house, hole) => house.floors[picked.floor].walls.find(({ id }) => id === hole.wallId);
  const shownHouse = () => drag?.house ?? state.house;
  const baseOf = (house) => elevations(house)[picked.floor];

  // How far one foot along the wall and one foot up go on the screen.
  function axes() {
    const house = state.house;
    const wall = wallIn(house, holeIn(house));
    const [from, along] = [pointOnWall(wall, 0), unit(wall.a, wall.b)];
    const [o, p, q] = [[0, 0], [1, 0], [0, 1]].map(([s, y]) =>
      view.toScreen({ x: from.x + along.x * s, y, z: from.z + along.z * s }, picked.floor));
    return { across: { x: p.x - o.x, y: p.y - o.y }, up: { x: q.x - o.x, y: q.y - o.y } };
  }
  const lengthOf = ({ x, y }) => Math.hypot(x, y);

  // Turns a movement on the screen into feet along the wall and up. From nearly above or along
  // the wall one of them hardly shows, and then it can't be steered.
  function feetFor(dx, dy) {
    const { across, up } = axes();
    const scale = view.pixelsPerFoot;
    const turned = across.x * up.y - across.y * up.x;
    if (Math.abs(turned) > 0.04 * scale * scale) {
      return { along: (dx * up.y - dy * up.x) / turned, up: (across.x * dy - across.y * dx) / turned };
    }
    const on = (axis) => (lengthOf(axis) < 0.2 * scale ? 0 : (dx * axis.x + dy * axis.y) / lengthOf(axis) ** 2);
    return lengthOf(across) > lengthOf(up) ? { along: on(across), up: 0 } : { along: 0, up: on(up) };
  }

  // Places along a wall that a hole lines up with: its middle, and openings above and below it.
  function guides(wall) {
    const { floor } = picked;
    const places = [wallLength(wall) / 2];
    for (const other of [state.house.floors[floor - 1], state.house.floors[floor + 1]]) {
      for (const opening of other?.openings ?? []) {
        const centre = pointOnWall(other.walls.find(({ id }) => id === opening.wallId), opening.offset);
        const { along, gap } = nearestOnLine(centre, wall.a, wall.b);
        if (gap < 0.3) places.push(along);
      }
    }
    return places;
  }
  function linedUp(wall, along, fallback, reach = CATCH) {
    const near = guides(wall).sort((p, q) => Math.abs(p - along) - Math.abs(q - along))[0];
    return Math.abs(near - along) <= reach ? near : fallback;
  }

  function changesFor({ x, y }, feet) {
    const { start, wall } = drag;
    const { type, width, height, sill, offset } = start;
    if (!x && !y) {
      const along = offset + feet.along;
      return { offset: linedUp(wall, along, offset + round(feet.along)), sill: Math.max(0, round(sill + feet.up)) };
    }
    if (type === 'circle') {
      const by = round((x ? x * feet.along : y * feet.up) + width) - width;
      const size = Math.max(SMALLEST_CUTOUT, Math.min(width + by, cutoutCap(state.house, picked.floor, wall.id) - (y < 0 ? 0 : sill), y < 0 ? sill + height : Infinity));
      return { width: size, offset: offset + (x * (size - width)) / 2, sill: y < 0 ? sill + height - size : sill };
    }
    if (x) {
      const size = Math.max(SMALLEST_CUTOUT, round(width + x * feet.along));
      const [from, to] = [SIZES.openingMargin, wallLength(wall) - SIZES.openingMargin];
      const edge = offset - (x * width) / 2;
      const fits = Math.min(size, x > 0 ? to - edge : edge - from, roomBeside(wall, start, x));
      return { width: fits, offset: edge + (x * fits) / 2 };
    }
    if (y > 0) return { height: Math.max(SMALLEST_CUTOUT, round(height + feet.up)) };
    const bottom = Math.min(sill + height - SMALLEST_CUTOUT, Math.max(0, round(sill + feet.up)));
    return { sill: bottom, height: sill + height - bottom };
  }

  // How wide a hole can get on one side before it meets the next opening.
  function roomBeside(wall, { id, offset, width }, side) {
    const gaps = state.house.floors[picked.floor].openings
      .filter((other) => other.wallId === wall.id && other.id !== id && (other.offset - offset) * side > 0)
      .map((other) => (other.offset - offset) * side - sizeOf(other).width / 2 + width / 2);
    return Math.min(Infinity, ...gaps);
  }

  function highlight() {
    const house = shownHouse();
    const hole = holeIn(house);
    const wall = wallIn(house, hole);
    const along = unit(wall.a, wall.b);
    const { x, z } = pointOnWall(wall, hole.offset);
    const face = new Mesh(cutoutFace(hole));
    face.position.set(x, baseOf(house), z);
    face.rotation.y = Math.atan2(-along.z, along.x);
    view.setHighlight(new Group().add(face), picked.floor);
  }

  function place() {
    if (!picked) return;
    const house = shownHouse();
    const hole = holeIn(house);
    if (!hole) return;
    const wall = wallIn(house, hole);
    const at = (along, y) => view.toScreen({ ...pointOnWall(wall, hole.offset + along), y: baseOf(house) + hole.sill + y }, picked.floor);
    const middle = at(0, hole.height / 2);
    const corners = [-1, 1].flatMap((side) => [0, hole.height].map((y) => at((side * hole.width) / 2, y)));
    const spread = (axis) => Math.max(...corners.map((p) => p[axis])) - Math.min(...corners.map((p) => p[axis]));
    body.style.width = `${Math.max(40, spread('x'))}px`;
    body.style.height = `${Math.max(40, spread('y'))}px`;
    body.style.transform = `translate(${middle.x}px, ${middle.y}px) translate(-50%, -50%)`;
    const { across, up } = axes();
    for (const { dot, x, y } of dots) {
      const edge = at((x * hole.width) / 2, hole.height / 2 + (y * hole.height) / 2);
      const way = x ? { x: across.x * x, y: across.y * x } : { x: up.x * y, y: up.y * y };
      const size = lengthOf(way);
      // Seen end on, a side can't be told from the middle.
      dot.hidden = size < 0.2 * view.pixelsPerFoot;
      const far = Math.max(REACH, Math.hypot(edge.x - middle.x, edge.y - middle.y));
      dot.style.transform = `translate(${middle.x + (way.x / size) * far}px, ${middle.y + (way.y / size) * far}px) translate(-50%, -50%)`;
    }
  }

  function show() {
    layer.hidden = panel.hidden = !picked;
    if (!picked) {
      view.setHighlight(null);
      return;
    }
    const hole = holeIn(shownHouse());
    const [width, height, sill] = [hole.width, hole.height, hole.sill].map(short);
    body.setAttribute('aria-label', `${NAMES[hole.type]}, ${width} by ${height} ft, ${sill} ft from the floor. Arrow keys move it.`);
    for (const { type, button } of choices) button.setAttribute('aria-pressed', type === hole.type);
    for (const { key, input, entry, caption } of fields) {
      if (document.activeElement !== input || drag) input.value = short(hole[key]);
      // A circle has one size.
      if (key === 'height') entry.hidden = hole.type === 'circle';
      if (key === 'width') caption.textContent = hole.type === 'circle' ? 'Across' : 'Wide';
    }
    highlight();
    place();
  }

  function set(changes) {
    drag = null;
    const next = changeCutout(state.house, picked.floor, picked.id, changes);
    if (next !== state.house) commit(next);
    if (picked) show();
  }

  function open(floor, id) {
    picked = { floor, id };
    drag = null;
    show();
  }

  function close() {
    cancel();
    if (!picked) return;
    const hadFocus = layer.contains(document.activeElement) || panel.contains(document.activeElement);
    picked = null;
    show();
    if (hadFocus) ui.studio.solid.focus({ preventScroll: true });
  }

  function cancel() {
    if (!drag) return false;
    const { house } = drag;
    drag = null;
    if (house !== state.house) preview(state.house);
    show();
    return true;
  }

  function refresh() {
    drag = null;
    if (!picked) return;
    if (holeIn(state.house) && isCutout(holeIn(state.house))) show();
    else close();
  }

  function erase() {
    const { floor, id } = picked;
    cancel();
    close();
    commit(removePart(state.house, { kind: 'opening', id, floor }));
  }

  // Cuts a new hole in a wall at a point along it, and picks it. Returns whether there was room.
  function start(floor, wall, type, along) {
    picked = { floor, id: null };
    const at = linedUp(wall, along, round(along), 1);
    picked = null;
    const before = state.house.floors[floor].openings;
    const next = addCutout(state.house, floor, type, wall.id, at);
    if (next === state.house) return false;
    commit(next);
    if (state.house !== next) return true;
    const old = new Set(before.map(({ id }) => id));
    const added = next.floors[floor].openings.find(({ id }) => !old.has(id));
    if (added) open(floor, added.id);
    return true;
  }

  for (const [element, side] of [[body, { x: 0, y: 0 }], ...dots.map(({ dot, x, y }) => [dot, { x, y }])]) {
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      body.focus({ preventScroll: true });
      element.setPointerCapture(event.pointerId);
      const hole = holeIn(state.house);
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: hole, wall: wallIn(state.house, hole), house: state.house };
    });
    element.addEventListener('pointermove', (event) => {
      if (event.pointerId !== drag?.pointerId) return;
      const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
      // A tap that trembles moves nothing.
      if (!drag.isMoving && Math.hypot(dx, dy) < 4) return;
      drag.isMoving = true;
      const next = changeCutout(state.house, picked.floor, picked.id, changesFor(side, feetFor(dx, dy)));
      const [old, now] = [drag.house, next].map(holeIn);
      if (['width', 'height', 'sill', 'offset'].every((key) => Math.abs(old[key] - now[key]) < 1e-6)) return;
      drag.house = next;
      preview(next);
      show();
    });
    element.addEventListener('pointerup', (event) => {
      if (event.pointerId !== drag?.pointerId) return;
      const { house } = drag;
      if (house === state.house) {
        cancel();
        return;
      }
      commit(house);
      if (state.house !== house && drag) cancel();
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      element.addEventListener(type, (event) => { if (event.pointerId === drag?.pointerId) cancel(); });
    }
  }
  body.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { offset, sill } = holeIn(state.house);
    // Right on the screen may be either way along the wall.
    const right = axes().across.x < 0 ? -STEP : STEP;
    const changes = {
      ArrowRight: { offset: offset + right }, ArrowLeft: { offset: offset - right },
      ArrowUp: { sill: sill + STEP }, ArrowDown: { sill: sill - STEP },
    }[event.key];
    if (!changes) return;
    event.preventDefault();
    set(changes);
  });

  return {
    open, start, close, cancel, refresh, place,
    erase() { if (picked) erase(); },
    get isOpen() { return picked !== null; },
  };
}

export const SHAPES = Object.keys(CUTOUTS).map((type) => ({ type, name: NAMES[type], icon: icon(ICONS[type]) }));
