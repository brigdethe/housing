import { Group, Mesh } from 'three';
import { add, addButton, addIconButton } from './elements.js';
import { wallHeights } from './heights.js';
import { SIZES, distance, elevations, onGrid, pointOnWall, sizeOf, step, unit } from './house.js';
import { pathCorners } from './model/garden.js';
import { fromRings, raise, toRings } from './model/shapes.js';
import {
  RAIL_WALL, RANGES, SHORTEST, addPart, canopiesOf, changePart, createIndoors, fromFace, partsOf, raisedBy, removeOutsidePart, setCanopy, setGrass, setRail, setRaised, setSteps,
  stepsOf, takesCanopy, takesSteps,
} from './outside.js';
import { wallAt } from './pull.js';
import { nearestOnLine } from './walls.js';

// Placing and changing what stands outside, in 3D. The Outside panel offers the parts. One
// that was chosen goes where someone taps, and a path or a railing also where they drag. A tap
// on a part picks it: dots resize it, and its own panel has its sizes and styles. As in
// pull.js, the house changes along and letting go makes it one step.

const STEP = SIZES.grid;
// The dots stay this far from the middle of a small part, in pixels, to leave room for a finger.
const REACH = 36;
// A drag shorter than this many pixels is a tap.
const STILL = 6;
// How much ground shows round the house when the panel opens, in feet.
const ROOM = 10;
// How near a door a path has to start to line up with it, in feet.
const NEAR_DOOR = 3;

const TOOLS = [
  { type: 'railing', name: 'Railing', hint: 'Drag along the ground, or tap front steps, a balcony or a low wall.', icon: 'M3 6h18M3 18.5h18M5 6v14M19 6v14M8.5 6v12.5M12 6v12.5M15.5 6v12.5' },
  { type: 'steps', name: 'Steps', hint: 'Tap an outside door.', icon: 'M2.5 20.5h19M4 20.5v-4h4.5v-4H13v-4h7.5v12' },
  { type: 'canopy', name: 'Porch roof', hint: 'Tap an outside door or window.', icon: 'M2.5 10.5 12 4l9.5 6.5zM5 10.5V21M19 10.5V21M9.5 21v-7h5v7' },
  { type: 'path', name: 'Path', hint: 'Drag from a door outwards, or anywhere on the ground.', icon: 'M8.5 3 4 21M15.5 3 20 21M12 4v3m0 4v3m0 4v3' },
  { type: 'tree', name: 'Tree', hint: 'Tap the ground. Tap again for more.', icon: 'M12 21v-7M12 15a5.8 5.8 0 1 1 0-11.6A5.8 5.8 0 0 1 12 15zM9 21h6' },
  { type: 'bush', name: 'Bush', hint: 'Tap the ground. Tap again for more.', icon: 'M3 19.5h18M5 19.5a4 4 0 0 1 .8-7.2 4.6 4.6 0 0 1 8.3-2.4 4.4 4.4 0 0 1 5 9.6' },
];
const draw = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const MOVE = 'M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5';

const RAILS = [['bars', 'Bars'], ['posts', 'Posts'], ['glass', 'Glass']];
// What the panel of each kind offers. A style of null takes the railing away.
const KINDS = {
  steps: { title: 'Front steps', sizes: [['width', 'Wide'], ['landing', 'Deep']], styles: [[null, 'Open'], ...RAILS], key: 'rail' },
  canopy: { title: 'Porch roof', sizes: [['width', 'Wide'], ['depth', 'Deep']], styles: [['gable', 'Pointed'], ['flat', 'Flat']], key: 'style', hasPosts: true },
  railing: { title: 'Railing', sizes: [], styles: RAILS, key: 'style' },
  wallRail: { title: 'Railing', sizes: [], styles: RAILS, key: 'rail' },
  balcony: { title: 'Balcony railing', sizes: [], styles: [[null, 'Plain'], ...RAILS], key: 'rail', isFixed: true },
  path: { title: 'Path', sizes: [['width', 'Wide']], styles: [] },
  tree: { title: 'Tree', sizes: [['size', 'High']], styles: [['round', 'Round'], ['pine', 'Pine']], key: 'style' },
  bush: { title: 'Bush', sizes: [['size', 'Wide']], styles: [] },
};
const SIZE_NAMES = { width: 'Width in feet', landing: 'Depth of the landing in feet', depth: 'Depth in feet', size: 'Size in feet' };
const short = (value) => Number(value.toFixed(2));
const dot = (p, q) => p.x * q.x + p.z * q.z;
const lists = { wallRail: 'walls', balcony: 'balconies' };

// `preview` shows a house without making it a step, and `commit` makes it one. `onPick` runs
// when a part is picked or placed, and `say` shows a short message.
export function createOutsideControls({ ui, view, state, preview, commit, onPick, say }) {
  let tool = null;
  // What is picked: its kind, floor and id.
  let picked = null;
  let drag = null;
  // A path or a railing that is being drawn.
  let line = null;

  const layer = add(ui.paper, 'div', 'pull outside', { hidden: true });
  const body = add(layer, 'div', 'outside-body', { tabIndex: 0 });
  body.setAttribute('role', 'group');
  body.innerHTML = draw(MOVE);
  const dots = [0, 1, 2].map(() => {
    const element = add(layer, 'div', 'outside-dot');
    element.setAttribute('aria-hidden', 'true');
    return element;
  });

  // The panel with all parts.
  const picker = add(ui.paper, 'section', 'pull-panel outside-panel island', { hidden: true });
  picker.setAttribute('aria-label', 'Outside');
  const tiles = add(picker, 'div', 'cut-row outside-tiles');
  const tileButtons = TOOLS.map(({ type, name, icon }) => {
    const button = addButton(tiles, 'outside-tile', () => choose(tool === type ? null : type), { title: name });
    button.innerHTML = draw(icon);
    add(button, 'span', '', { textContent: name });
    return { type, button };
  });
  const ground = add(picker, 'div', 'cut-row');
  const lawn = addButton(ground, 'pull-choice', () => commit(setGrass(state.house, !state.house.outside?.grass)), { textContent: 'Grass' });
  const raised = addSize(ground, 'House height', 'House height above the ground in feet', (value) => commit(setRaised(state.house, value)));
  addIconButton(ground, 'close', 'Done', close);
  const hint = add(picker, 'p', 'outside-hint', { hidden: true });
  hint.setAttribute('role', 'status');

  // The panel of the picked part, filled for its kind.
  const panel = add(ui.paper, 'section', 'pull-panel outside-panel island', { hidden: true });
  panel.setAttribute('aria-label', 'Outside part');
  let fields = [];
  let styles = [];
  let posts = null;
  let shownKind = null;
  ui.controls.push(layer, picker, panel);

  function addSize(parent, text, name, change) {
    const entry = add(parent, 'label', 'pull-entry');
    add(entry, 'span', 'pull-title', { textContent: text });
    const input = add(entry, 'input', '', { type: 'number', step: 'any', inputMode: 'decimal' });
    input.setAttribute('aria-label', name);
    input.addEventListener('change', () => {
      if (Number.isFinite(input.valueAsNumber)) change(input.valueAsNumber);
      input.blur();
      show();
    });
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
    return input;
  }

  function fillPanel(kind) {
    if (shownKind === kind) return;
    shownKind = kind;
    panel.replaceChildren();
    const { title, sizes, styles: choices, hasPosts, isFixed } = KINDS[kind];
    const head = add(panel, 'div', 'cut-row');
    add(head, 'span', 'pull-title outside-title', { textContent: title });
    fields = sizes.map(([key, text]) => ({ key, input: addSize(head, text, SIZE_NAMES[key], (value) => set({ [key]: value })) }));
    if (!isFixed) addIconButton(head, 'delete', `Delete ${title.toLowerCase()}`, erase);
    addIconButton(head, 'close', 'Done', close);
    const row = choices.length ? add(panel, 'div', 'cut-row') : null;
    styles = choices.map(([value, text]) => ({
      value, button: addButton(row, 'pull-choice', () => set({ [KINDS[kind].key]: value ?? undefined }), { textContent: text }),
    }));
    posts = hasPosts ? addButton(row, 'pull-choice', () => set({ posts: !itemIn(state.house).posts }), { textContent: 'Posts' }) : null;
  }

  const shownHouse = () => drag?.house ?? state.house;

  // The sizes and styles of what is picked, or undefined once it is gone or doesn't show.
  function itemIn(house) {
    const { kind, floor, id } = picked;
    if (kind === 'steps') return stepsOf(house).find((item) => item.id === id);
    if (kind === 'canopy') return canopiesOf(house).find((item) => item.id === id && item.floor === floor);
    if (kind === 'balcony') return house.floors[floor]?.balconies?.find((item) => item.id === id);
    if (kind === 'wallRail') {
      const wall = house.floors[floor]?.walls.find((item) => item.id === id);
      return wall?.rail && wallHeights(house)[floor].get(id) <= RAIL_WALL ? wall : undefined;
    }
    return partsOf(house).find((part) => part.id === id);
  }

  function changed(house, changes) {
    const { kind, floor, id } = picked;
    if (kind === 'steps') return setSteps(house, id, changes);
    if (kind === 'canopy') return setCanopy(house, floor, id, changes);
    if (lists[kind]) return setRail(house, floor, lists[kind], id, changes.rail);
    return changePart(house, id, changes);
  }

  // Where the picked part is, at which height, and what its dots do with a movement in feet.
  function shapeOf(house) {
    const item = itemIn(house);
    const { kind, floor } = picked;
    const low = -raisedBy(house);
    if (kind === 'steps' || kind === 'canopy') {
      const { frame, width } = item;
      const [key, reach] = kind === 'steps' ? ['landing', item.reach] : ['depth', item.depth];
      const y = kind === 'steps' ? 0 : elevations(house)[floor] + item.above + 0.35;
      const wider = (side) => ({ at: fromFace(frame, (side * width) / 2, reach / 2), by: (feet) => ({ width: onGrid(width + side * 2 * dot(feet, frame.along)) }) });
      return {
        y, middle: fromFace(frame, 0, reach / 2),
        corners: [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([side, far]) => fromFace(frame, (side * width) / 2, far * reach)),
        dots: [wider(-1), wider(1), { at: fromFace(frame, 0, reach), by: (feet) => ({ [key]: onGrid(item[key] + dot(feet, frame.out)) }) }],
      };
    }
    if (kind === 'balcony') {
      const { a, b } = item;
      return { y: elevations(house)[floor], middle: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, corners: [a, { x: b.x, z: a.z }, b, { x: a.x, z: b.z }], dots: [] };
    }
    if (kind === 'tree' || kind === 'bush') {
      const { x, z, size } = item;
      const r = kind === 'tree' ? size * 0.1 : size / 2;
      const side = { x: x + size / 2, z };
      return {
        y: low, middle: item, move: (feet) => ({ x: onGrid(x + feet.x), z: onGrid(z + feet.z) }),
        corners: [{ x: x - r, z: z - r }, { x: x + r, z: z - r }, { x: x + r, z: z + r }, { x: x - r, z: z + r }],
        dots: [kind === 'tree' ? { at: item, up: size, by: (_, up) => ({ size: onGrid(size + up) }) }
          : { at: side, by: (feet) => ({ size: onGrid(size + 2 * feet.x) }) }],
      };
    }
    const { a, b } = item;
    const isWall = kind === 'wallRail';
    const ahead = unit(a, b);
    const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const shape = {
      y: isWall ? elevations(house)[floor] + wallHeights(house)[floor].get(item.id) : low, middle,
      corners: pathCorners({ a, b, width: item.width ?? 0.6 }), dots: [],
    };
    if (isWall) return shape;
    const end = (key, other) => ({ at: item[key], by: (feet) => ({ [key]: straight({ x: onGrid(item[key].x + feet.x), z: onGrid(item[key].z + feet.z) }, item[other]) }) });
    const shift = (p, feet) => ({ x: p.x + onGrid(feet.x), z: p.z + onGrid(feet.z) });
    shape.move = (feet) => ({ a: shift(a, feet), b: shift(b, feet) });
    shape.dots = [end('a', 'b'), end('b', 'a')];
    if (item.width) {
      const side = { x: -ahead.z, z: ahead.x };
      shape.dots.push({ at: step(middle, ahead, 0, item.width / 2), by: (feet) => ({ width: onGrid(item.width + 2 * dot(feet, side)) }) });
    }
    return shape;
  }

  // Lines that are nearly along an axis become so.
  function straight(p, from) {
    const [dx, dz] = [Math.abs(p.x - from.x), Math.abs(p.z - from.z)];
    if (dx < dz * 0.12) return { x: from.x, z: p.z };
    return dz < dx * 0.12 ? { x: p.x, z: from.z } : p;
  }

  function place() {
    if (!picked || layer.hidden) return;
    const { y, middle, dots: ends, move } = shapeOf(shownHouse());
    const at = (p, up = 0) => view.toScreen({ x: p.x, y: y + up, z: p.z }, picked.floor);
    const centre = at(middle);
    body.hidden = !move;
    body.style.transform = `translate(${centre.x}px, ${centre.y}px) translate(-50%, -50%)`;
    dots.forEach((element, i) => {
      element.hidden = !ends[i];
      if (!ends[i]) return;
      const end = at(ends[i].at, ends[i].up ?? 0);
      const [dx, dy] = [end.x - centre.x, end.y - centre.y];
      const size = Math.hypot(dx, dy);
      // A part seen end on keeps its dots apart, in the order they have.
      const [wayX, wayY] = size > 1 ? [dx / size, dy / size] : [0, -1];
      const far = Math.max(move ? REACH : 22, size);
      element.style.transform = `translate(${centre.x + wayX * far}px, ${centre.y + wayY * far}px) translate(-50%, -50%)`;
    });
  }

  const box = (corners, y) => new Group().add(new Mesh(raise(fromRings([toRings(corners)]), y, y + 0.05)));

  function show() {
    const isOpen = !picker.hidden;
    const { house } = state;
    layer.hidden = panel.hidden = !picked;
    lawn.setAttribute('aria-pressed', Boolean(house.outside?.grass));
    if (document.activeElement !== raised) raised.value = short(raisedBy(house));
    for (const { type, button } of tileButtons) button.setAttribute('aria-pressed', type === tool);
    hint.hidden = !tool;
    hint.textContent = TOOLS.find(({ type }) => type === tool)?.hint ?? '';
    view.canvas.classList.toggle('is-placing', Boolean(tool));
    if (!picked) {
      if (isOpen && !line) view.setHighlight(null);
      return;
    }
    const item = itemIn(shownHouse());
    const { kind } = picked;
    fillPanel(kind);
    body.setAttribute('aria-label', `${KINDS[kind].title}. Arrow keys move it.`);
    for (const { key, input } of fields) if (document.activeElement !== input || drag) input.value = short(item[key]);
    for (const { value, button } of styles) button.setAttribute('aria-pressed', (item[KINDS[kind].key] ?? null) === value);
    posts?.setAttribute('aria-pressed', Boolean(item.posts));
    if (posts) posts.hidden = picked.floor > 0;
    const { corners, y } = shapeOf(shownHouse());
    view.setHighlight(box(corners, y), picked.floor);
    place();
  }

  function open(next) {
    onPick();
    picker.hidden = true;
    tool = null;
    drag = null;
    picked = next;
    show();
  }

  function openPicker() {
    letGo();
    onPick();
    picker.hidden = false;
    show();
    view.showGround(ROOM, picker.offsetHeight);
  }

  function choose(type) {
    tool = type;
    show();
  }

  // Lets go of the picked part, and leaves the panel with all parts as it is.
  function letGo() {
    cancel();
    if (!picked) return;
    picked = null;
    view.setHighlight(null);
    show();
  }

  function close() {
    const hadFocus = [layer, panel, picker].some((element) => element.contains(document.activeElement));
    letGo();
    tool = null;
    picker.hidden = true;
    show();
    if (hadFocus) ui.studio.solid.focus({ preventScroll: true });
  }

  function cancel() {
    if (line) {
      line = null;
      view.setHighlight(null);
      return true;
    }
    if (!drag) return false;
    const { house } = drag;
    drag = null;
    if (house !== state.house) preview(state.house);
    show();
    return true;
  }

  function refresh() {
    drag = null;
    if (picked && !itemIn(state.house)) {
      picked = null;
      view.setHighlight(null);
      show();
    } else if (picked || !picker.hidden) show();
  }

  function set(changes) {
    drag = null;
    const next = changed(state.house, changes);
    if (next !== state.house) commit(next);
    if (picked) show();
  }

  function erase() {
    const { kind, floor, id } = picked;
    const { house } = state;
    letGo();
    if (kind === 'steps') commit(setSteps(house, id, null));
    else if (kind === 'canopy') commit(setCanopy(house, floor, id, null));
    else if (lists[kind]) commit(setRail(house, floor, lists[kind], id));
    else commit(removeOutsidePart(house, id));
  }

  // The opening someone tapped on or near, of those that can have the part.
  function openingAt(hit, takes, reach = 2) {
    const data = state.house.floors[hit?.floor];
    if (!data || hit.outside) return null;
    const near = data.openings.flatMap((opening) => {
      const wall = data.walls.find(({ id }) => id === opening.wallId);
      const { gap, along } = nearestOnLine(hit.point, wall.a, wall.b);
      const aside = Math.abs(along - opening.offset) - sizeOf(opening).width / 2;
      return gap < 1.5 && aside < reach && takes(state.house, hit.floor, opening) ? [{ opening, aside: Math.max(0, aside) }] : [];
    });
    return near.sort((p, q) => p.aside - q.aside)[0]?.opening ?? null;
  }

  // The place in front of a door or its steps that a path starts from, if one is near.
  function doorstepNear(p, hit) {
    const { house } = state;
    const steps = stepsOf(house);
    const places = house.floors[0].openings.filter((opening) => takesSteps(house, 0, opening)).map((opening) => {
      const flight = steps.find(({ id }) => id === opening.id);
      const { frame } = flight ?? stepsOf({ ...house, floors: [{ ...house.floors[0], openings: [{ ...opening, steps: { width: 3, landing: 2 } }] }] })[0];
      return { id: opening.id, at: fromFace(frame, 0, flight ? flight.reach : 0), out: frame.out };
    });
    const tapped = hit?.outside?.kind === 'steps' ? hit.outside.id : openingAt(hit, takesSteps, 0.5)?.id;
    return places.find(({ id }) => id === tapped)
      ?? places.filter(({ at }) => p && distance(at, p) < NEAR_DOOR).sort((q, r) => distance(q.at, p) - distance(r.at, p))[0] ?? null;
  }

  const groundAt = ({ clientX, clientY }) => view.pointAt(clientX, clientY, -raisedBy(state.house));
  const snapped = ({ x, z }) => ({ x: onGrid(x), z: onGrid(z) });

  // Makes a new part a step, and picks it unless more of them may follow.
  function put(next, find, isRepeated = false) {
    if (next === state.house) return;
    const wasRaised = raisedBy(state.house);
    commit(next);
    if (state.house !== next) return;
    const height = raisedBy(next);
    if (height !== wasRaised) say(`The house now stands ${height} ft up, so the steps have something to climb. Change it under Outside.`);
    if (!isRepeated) open(find(next));
  }
  const putPart = (type, at) => {
    const next = addPart(state.house, type, at);
    if (next === state.house) say('There is no room for more. Delete something outside first.');
    put(next, (house) => ({ kind: type, floor: 0, id: partsOf(house).at(-1).id }), type === 'tree' || type === 'bush');
  };

  function putTool(event) {
    const { clientX, clientY } = event;
    const { house } = state;
    const hit = view.hitModel(clientX, clientY);
    const on = hit?.outside;
    if (tool === 'steps' || tool === 'canopy') {
      const isSteps = tool === 'steps';
      if (on?.kind === tool) return open(on);
      const opening = openingAt(hit, isSteps ? takesSteps : takesCanopy);
      if (!opening) return say(isSteps ? 'Steps go at an outside door downstairs, or a hole that reaches the floor.' : 'A porch roof goes over an outside door or window.');
      const { floor } = hit;
      const next = isSteps ? setSteps(house, opening.id, {}) : setCanopy(house, floor, opening.id, {});
      if (next === house) return open({ kind: tool, floor, id: opening.id });
      return put(next, () => ({ kind: tool, floor, id: opening.id }));
    }
    if (tool === 'railing') {
      if (on?.kind === 'steps') return put(setSteps(house, on.id, { rail: itemFor(on).rail ?? 'bars' }), () => on) ?? open(on);
      if (on?.kind === 'balcony') return put(setRail(house, on.floor, 'balconies', on.id, itemFor(on).rail ?? 'bars'), () => on) ?? open(on);
      if (['railing', 'wallRail'].includes(on?.kind)) return open(on);
      if (hit && !on && !hit.isGround) {
        const heights = wallHeights(house)[hit.floor];
        const point = { ...hit.point, y: hit.point.y - elevations(house)[hit.floor] };
        const data = house.floors[hit.floor];
        const wall = data.walls.find(({ id }) => id === hit.wallId) ?? (hit.isWall ? wallAt(data, point, hit.normal, heights) : null);
        if (!wall || heights.get(wall.id) > RAIL_WALL) return say('A railing goes on the ground, front steps, a balcony or a wall of 6 ft or lower.');
        return put(setRail(house, hit.floor, 'walls', wall.id, 'bars'), () => ({ kind: 'wallRail', floor: hit.floor, id: wall.id }));
      }
    }
    const p = groundAt(event);
    if (tool === 'path') {
      const door = doorstepNear(p, hit);
      const a = door?.at ?? snapped(p);
      return putPart('path', { a, b: step(a, door?.out ?? { x: 0, z: 1 }, 12, 0) });
    }
    if ((hit && !hit.isGround && on?.kind !== 'path') || createIndoors(house)(p)) return say('That goes on the ground, outside the house.');
    if (tool === 'railing') return putPart('railing', { a: snapped({ x: p.x - 4, z: p.z }), b: snapped({ x: p.x + 4, z: p.z }) });
    return putPart(tool, snapped(p));
  }

  const itemFor = (ref) => {
    const before = picked;
    picked = ref;
    const item = itemIn(state.house);
    picked = before;
    return item;
  };

  // A tap in 3D. Returns whether it was for something outside.
  function tap(event) {
    if (tool) {
      putTool(event);
      return true;
    }
    const hit = view.hitModel(event.clientX, event.clientY);
    let on = hit?.outside;
    if (on?.kind === 'path') {
      const paths = partsOf(state.house).filter(({ type }) => type === 'path')
        .map(({ id, a, b, width }) => ({ id, past: nearestOnLine(hit.point, a, b).gap - width / 2 }));
      on = { ...on, id: paths.sort((p, q) => p.past - q.past)[0].id };
    }
    if (!on || !itemFor(on)) {
      letGo();
      return false;
    }
    open(on);
    return true;
  }

  // Paths and railings are drawn by dragging, before the view would turn.
  const { canvas } = view;
  canvas.addEventListener('pointerdown', (event) => {
    if (line) {
      cancel();
      return;
    }
    if (!['path', 'railing'].includes(tool) || event.button !== 0 || !event.isPrimary || view.lift !== 1) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const p = groundAt(event);
    const door = tool === 'path' ? doorstepNear(p, view.hitModel(event.clientX, event.clientY)) : null;
    line = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, type: tool, a: door?.at ?? snapped(p), b: null };
  }, true);
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== line?.pointerId) return;
    event.stopImmediatePropagation();
    if (!line.b && Math.hypot(event.clientX - line.x, event.clientY - line.y) < STILL) return;
    line.b = straight(snapped(groundAt(event)), line.a);
    if (distance(line.a, line.b) < SHORTEST) return;
    view.setHighlight(box(pathCorners({ a: line.a, b: line.b, width: line.type === 'path' ? 4 : 0.6 }), -raisedBy(state.house)), 0);
  }, true);
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId !== line?.pointerId) return;
    event.stopImmediatePropagation();
    const { a, b, type } = line;
    line = null;
    view.setHighlight(null);
    if (!b) tap(event);
    else if (distance(a, b) >= SHORTEST) putPart(type, { a, b });
  }, true);
  canvas.addEventListener('pointercancel', (event) => { if (event.pointerId === line?.pointerId) cancel(); }, true);

  // Dragging the picked part or one of its dots.
  [body, ...dots].forEach((element, index) => {
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      body.focus({ preventScroll: true });
      element.setPointerCapture(event.pointerId);
      const shape = shapeOf(state.house);
      const by = index === 0 ? shape.move : shape.dots[index - 1].by;
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, by, height: shape.y, house: state.house };
    });
    element.addEventListener('pointermove', (event) => {
      if (event.pointerId !== drag?.pointerId) return;
      if (!drag.isMoving && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < STILL) return;
      drag.isMoving = true;
      const [from, to] = [[drag.x, drag.y], [event.clientX, event.clientY]].map(([x, y]) => view.pointAt(x, y, drag.height));
      const changes = drag.by({ x: to.x - from.x, z: to.z - from.z }, (drag.y - event.clientY) * view.feetPerPixelUp);
      const next = changed(state.house, changes);
      // Nothing that stands on the ground goes into the house.
      if (next === drag.house || (changes.x !== undefined && createIndoors(next)(changes))) return;
      if (JSON.stringify(next.outside) === JSON.stringify(drag.house.outside) && next.floors === drag.house.floors) return;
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
  });
  body.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    const { move, middle, y } = shapeOf(state.house);
    if (!way || !move) return;
    event.preventDefault();
    // The way on the ground that goes most nearly where the arrow points on the screen.
    const from = view.toScreen({ ...middle, y });
    const score = ([x, z]) => {
      const to = view.toScreen({ x: middle.x + x, y, z: middle.z + z });
      return (to.x - from.x) * way[0] + (to.y - from.y) * way[1];
    };
    const [x, z] = [[1, 0], [-1, 0], [0, 1], [0, -1]].sort((p, q) => score(q) - score(p))[0];
    const changes = move({ x: x * STEP, z: z * STEP });
    if (changes.x === undefined || !createIndoors(state.house)(changes)) set(changes);
  });

  return {
    openPicker, tap, place, refresh, close, letGo, cancel,
    // Deletes the picked part. A balcony is only deleted in Plan.
    erase() {
      if (!picked) return false;
      if (!KINDS[picked.kind].isFixed) erase();
      return true;
    },
    get isOpen() { return picked !== null || !picker.hidden; },
  };
}
