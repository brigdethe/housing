import {
  add, addButton, addGroup, addIconButton, addLabelledButton, describe, handFocus, isBlocked, setBlocked,
} from './elements.js';
import { createInspection } from './inspection.js';
import { createMenu } from './menu.js';
import { createMessages } from './messages.js';
import { effectiveRoof, roofProblem } from './model/roof.js';

// The toolbar's tools, in order, with what an empty canvas says about each. Their names are
// the ones createTools knows.
const TOOLS = [
  { name: 'select', label: 'Select', hint: 'Draw a wall first, then select it' },
  { name: 'wall', label: 'Wall', hint: 'Drag to draw a wall' },
  { name: 'room', label: 'Room', hint: 'Drag to draw a room' },
  { name: 'door', label: 'Door', hint: 'Draw a wall first, then add a door' },
  { name: 'window', label: 'Window', hint: 'Draw a wall first, then add a window' },
  { name: 'stairs', label: 'Stairs', hint: 'Pick a spot for the stairs' },
  { name: 'column', label: 'Column', hint: 'Tap to place a column' },
  { name: 'balcony', label: 'Balcony', hint: 'Drag from an upstairs outside wall' },
  { name: 'erase', label: 'Erase', hint: 'There is nothing to erase yet' },
];
// The buttons beside a selected part, by what it is. Their names are ones createTools acts on.
const ACTIONS = { bearing: 'Load-bearing', flip: 'Flip', rotate: 'Rotate', delete: 'Delete' };
const PART_ACTIONS = { wall: ['bearing', 'delete'], column: ['delete'], balcony: ['delete'], door: ['flip', 'delete'], window: ['delete'],
  arch: ['delete'], circle: ['delete'], rectangle: ['delete'], stairs: ['rotate', 'delete'] };
const NOTHING_IN_3D = 'Nothing to show in 3D yet. Choose Plan to draw.';
const ROOFS = [
  { name: 'none', label: 'Off' }, { name: 'flat', label: 'Flat' }, { name: 'gable', label: 'Gable' }, { name: 'hip', label: 'Hip' },
];
const ROOF_REASONS = { balcony: 'Slopes need a footprint clear of balconies', open: 'Close the outside walls first', shape: 'Sloped roofs need a rectangular house' };
const NOTHING_TO_COPY = `${ROOF_REASONS.open} to copy them from the floor below`;
const FILE_ITEMS = [
  { name: 'new', label: 'New' },
  { name: 'open', label: 'Open' },
  {
    name: 'save', label: 'Save a copy',
    note: 'Your house is also saved in this browser. Clearing browser data deletes it.',
  },
  { name: 'example', label: 'Open an example' },
  { name: 'templates', label: 'Templates', note: 'Browse starter houses in a new tab.' },
];
// How far each key moves the lift slider.
const KEY_STEPS = {
  ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.25, PageDown: -0.25,
};

// What the Roof menu says about a house: which roof is chosen, why some can't be, and a note
// on why another one shows, or on how to look under it. `shown` is '1', '2' or 'both' floors.
export function describeRoof(house, shown) {
  const { roof } = house;
  const choices = Object.fromEntries(ROOFS.map(({ name }) =>
    [name, { reason: ROOF_REASONS[roofProblem(house, name)] ?? null, isChosen: !house.roofSections && name === roof }]));
  const effective = effectiveRoof(house);
  let note = '';
  if (roof !== 'none') {
    if (effective === 'none') note = `The ${roof} roof shows once the outside walls are closed.`;
    else if (shown !== 'both') note = 'The roof shows with all floors.';
    else if (roofProblem(house, roof) === 'balcony') note = 'Showing flat sections to keep balconies clear.';
    else if (effective !== roof) note = `Showing a flat roof for now, because a ${roof} roof needs a rectangular house.`;
    else note = 'To see inside, choose Off or show a single floor.';
  }
  if (house.roofSections) note = 'Choosing a roof resets all section edits.';
  return { note, choices };
}

// Builds the page round the canvas.
export function createUI(app, {
  onInspect, onRoofSection, onLocate,
  onTool, onAction, onUndo, onRedo, onSettings, onFloor, onRoof, onFile, onExample, onCopyWalls, onDuplicate, onAdd, onRemove, onLift, onAnimate, onZoom, onFit,
}) {
  const toolbar = add(app, 'header', 'toolbar');
  add(toolbar, 'h1', 'app-name', { textContent: 'House builder' });
  const drawing = addGroup(toolbar, 'tools', 'Drawing tools');
  const tools = new Map(TOOLS.map(({ name, label }) =>
    [name, addLabelledButton(drawing, 'tool-button', name, label, (event) => act(event, () => onTool(name)))]));
  const steps = addGroup(toolbar, 'steps', 'History');
  const undo = addIconButton(steps, 'undo', 'Undo', onUndo);
  const redo = addIconButton(steps, 'redo', 'Redo', onRedo);
  const choosing = addGroup(toolbar, 'floors', 'Floors');
  const floors = createMenu(choosing, {
    label: 'Floors', items: [], isChoice: true,
    onChoose: (name) => name === 'remove' ? onRemove() : name === 'settings' ? onSettings() : onFloor(name),
  });
  floors.button.replaceChildren();
  const floorText = add(floors.button, 'span', 'label');
  let floorCount = 0;
  let lifted = false;
  const addLevel = addButton(choosing, 'floor-button', onAdd, { textContent: '+ Add' });
  addLevel.setAttribute('aria-label', '+ Add floor');
  add(addLevel, 'span', '', { textContent: ' floor' });
  const roof = createMenu(toolbar, { label: 'Roof', items: ROOFS, isChoice: true, onChoose: onRoof });
  roof.root.classList.add('only-lifted');
  const file = createMenu(toolbar, { label: 'File', items: FILE_ITEMS, onChoose: onFile });

  const paper = add(app, 'main', 'paper');
  const mount = add(paper, 'div', 'canvas');

  const top = add(paper, 'div', 'top');
  const messages = createMessages(top, () => currentTool);
  const start = add(top, 'div', 'start');
  const hint = add(start, 'p', 'hint');
  const example = addButton(start, 'start-button', onExample, { textContent: 'Open an example' });
  const copyWalls = addButton(start, 'start-button', onCopyWalls, { textContent: 'Copy outside walls' });
  const duplicate = addButton(start, 'start-button', onDuplicate, { textContent: 'Duplicate floor' });
  const noCopy = add(start, 'p', 'start-note', { textContent: NOTHING_TO_COPY });

  // Why a greyed-out button can't be used, for screen readers, for a mouse resting on it and,
  // as a message, for whoever presses it.
  const reasons = new Map();
  function setReason(button, reason) {
    if (!reasons.has(button)) reasons.set(button, { note: add(app, 'p', '', { hidden: true }), title: button.title });
    const { note, title } = reasons.get(button);
    // Its message is out of date.
    if (note.textContent !== (reason ?? '')) messages.hide('reason');
    note.textContent = reason ?? '';
    button.title = reason ?? title;
    setBlocked(button, reason !== null);
    if (reason) describe(button, note);
    else button.removeAttribute('aria-describedby');
  }
  function act({ currentTarget }, run) {
    if (isBlocked(currentTarget)) messages.show('reason', currentTarget.title, { isBrief: true });
    else run();
  }

  const lifting = addGroup(paper, 'panel lift', 'Lift');
  const flat = addButton(lifting, 'text-button', () => onAnimate(0), { textContent: 'Flat', title: 'Draw from above' });
  const track = add(lifting, 'div', 'slider');
  const slider = add(track, 'input', '', { type: 'range', min: 0, max: 1, step: 'any', value: 0 });
  slider.setAttribute('aria-label', 'Lift into 3D');
  const solid = addButton(lifting, 'text-button', () => onAnimate(1), { textContent: '3D', title: 'See the house in 3D' });

  slider.addEventListener('input', () => onLift(Number(slider.value)));
  // Without steps, the browser's own arrow keys move too little to notice.
  slider.addEventListener('keydown', (event) => {
    const step = KEY_STEPS[event.key];
    if (!step || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const lift = Number(slider.value) + step;
    // Rounding lands exactly on both ends.
    onLift(Math.min(1, Math.max(0, Math.round(lift * 100) / 100)));
  });

  const zooming = addGroup(paper, 'panel zoom', 'Zoom');
  addIconButton(zooming, 'plus', 'Zoom in', () => onZoom(1.25));
  addIconButton(zooming, 'minus', 'Zoom out', () => onZoom(1 / 1.25));
  addIconButton(zooming, 'fit', 'Show the whole house', onFit);

  // Lengths and other marks, over everything else on the paper.
  const overlay = add(paper, 'div', 'overlay');
  overlay.setAttribute('aria-hidden', 'true');

  const inspection = createInspection(paper, flat, onInspect, onRoofSection, onLocate);
  function showLift(lift, lowering = false) {
    inspection.show(lift === 1 && !lowering);
    slider.value = lift;
    track.style.setProperty('--lift', lift);
    slider.setAttribute('aria-valuetext', lift === 0 ? 'Plan' : lift === 1 ? '3D' : `${Math.round(lift * 100)}% lifted`);
    flat.classList.toggle('is-current', lift === 0);
    solid.classList.toggle('is-current', lift === 1);
    if (lift === 0) {
      roof.close();
      handFocus(roof.root, flat);
    }
    app.classList.toggle('is-lifted', lift > 0);
  }
  showLift(0);

  const editRow = add(paper, 'div', 'edit-row');
  const panel = addGroup(editRow, 'transforms', 'Selection tools');
  const buttons = ['Multi', 'Copy', 'Paste', 'Mirror', 'Rotate', 'Delete', 'Cancel'].map((textContent) =>
    addButton(panel, '', () => onAction(textContent.toLowerCase()), { textContent }));
  const [multi, copy, paste, mirror, rotate, remove, cancel] = buttons;
  multi.title = 'Tap parts to add or remove them';
  const bar = addGroup(paper, 'actions', 'Selected part');
  bar.hidden = true;
  const actions = Object.entries(ACTIONS).map(([name, label]) =>
    [name, addLabelledButton(bar, 'action-button', name, label, () => onAction(name))]);

  let currentTool = tools.get(TOOLS[0].name);
  // What an empty canvas says: the tool's own hint, or in 3D how to get back to drawing.
  let toolHint = '';
  let isEmptyIn3D = false;
  const showHint = () => { hint.textContent = isEmptyIn3D ? NOTHING_IN_3D : toolHint; };

  return {
    studio: {
      paper, toolbar, drawing, tools, steps, choosing, floors, addLevel, file, roof,
      lifting, flat, solid, track, panel, multi, actions, captions: TOOLS,
    },
    mount,
    paper,
    overlay,
    bar,
    editRow,
    controls: [lifting, zooming, messages.list],
    showTransforms({ tool, selection, canPaste, pasting, multi: enabled, house }) {
      const kind = selection?.kind;
      const opening = kind === 'opening' && house.floors[selection.floor].openings.find((o) => o.id === selection.id);
      panel.hidden = tool !== 'select';
      paper.classList.toggle('pasting', Boolean(pasting));
      cancel.hidden = !pasting;
      multi.hidden = Boolean(pasting);
      multi.setAttribute('aria-pressed', Boolean(enabled));
      copy.hidden = !kind;
      paste.hidden = !canPaste || Boolean(pasting);
      mirror.hidden = !kind || (opening && opening.type !== 'door') || kind === 'column';
      rotate.hidden = !kind || ['stairs', 'column', 'opening'].includes(kind);
      remove.hidden = !['group', 'room'].includes(kind);
      for (const button of buttons) if (button.hidden) handFocus(button, pasting ? cancel : currentTool);
    },
    messages,
    showLift,
    inspection,
    showTool(name) {
      panel.hidden = name !== 'select';
      for (const [tool, button] of tools) button.setAttribute('aria-pressed', tool === name);
      toolHint = TOOLS.find((tool) => tool.name === name).hint;
      showHint();
      currentTool = tools.get(name);
    },
    showHistory({ canUndo, canRedo }) {
      // Enabled first, so either can take over the focus from the other.
      if (canUndo) undo.disabled = false;
      if (canRedo) redo.disabled = false;
      if (!canUndo) handFocus(undo, canRedo ? redo : currentTool);
      if (!canRedo) handFocus(redo, canUndo ? undo : currentTool);
      undo.disabled = !canUndo;
      redo.disabled = !canRedo;
    },
    // The hint for an empty floor, with the buttons that can fill it. In 3D it only shows
    // while all floors are empty, which is also when there is an example to open. Where Floor 1
    // `hasOpenWalls`, it says why they can't be copied.
    showStart({ isEmpty, hasExample, canCopy, hasOpenWalls, isLifted }) {
      isEmptyIn3D = isLifted && hasExample;
      showHint();
      start.classList.toggle('only-flat', !hasExample);
      if (!isEmpty) handFocus(start, currentTool);
      if (!hasExample) handFocus(example, currentTool);
      if (!canCopy) handFocus(copyWalls, currentTool);
      start.hidden = !isEmpty;
      example.hidden = !hasExample;
      copyWalls.hidden = !canCopy;
      duplicate.hidden = !isEmpty || !(canCopy || hasOpenWalls);
      noCopy.hidden = !hasOpenWalls;
    },
    showFloors({ chosen, isLifted, count, empty }) {
      choosing.setAttribute('aria-label', isLifted ? 'Floors to show' : 'Floor to draw');
      floorText.textContent = chosen === 'both' ? 'All floors' : `Floor ${chosen}`;
      floors.button.setAttribute('aria-label', floorText.textContent);
      floors.button.title = floorText.textContent;
      floors.button.dataset.level = chosen === 'both' ? '' : chosen;
      if (count !== floorCount || lifted !== isLifted) {
        floors.close();
        floorCount = count;
        lifted = isLifted;
        const options = Array.from({ length: count }, (_, i) => ({ name: String(i + 1), label: `Floor ${i + 1}` }));
        if (isLifted) options.unshift({ name: 'both', label: 'All floors' });
        else options.push({ name: 'settings', label: 'Floor settings', action: true });
        if (count > 1) options.push({ name: 'remove', label: 'Remove top floor', action: true });
        floors.populate(options);
      }
      const choices = {};
      if (isLifted) choices.both = { reason: null, isChosen: chosen === 'both' };
      for (let i = 1; i <= count; i++) {
        const reason = isLifted && empty.has(String(i)) ? `Nothing is drawn on Floor ${i} yet` : null;
        choices[i] = { reason, isChosen: chosen === String(i) };
      }
      floors.show({ choices, note: '' });
    },
    showRoof(house, shown) {
      roof.show(describeRoof(house, shown));
      inspection.load(house);
    },
    // The buttons for a selected part, or null for nothing.
    showActions(type, bearing = false) {
      if (!type) handFocus(bar, currentTool);
      bar.hidden = !type;
      if (!type) return;
      bar.setAttribute('aria-label', `Selected ${type}`);
      for (const [name, button] of actions) {
        button.hidden = !PART_ACTIONS[type].includes(name);
        if (name === 'bearing') {
          button.setAttribute('aria-pressed', bearing);
          button.title = 'An outside load-bearing wall supports up to 3 ft beyond its edge.';
        }
      }
    },
    // Keeps the hint and the selection's buttons out of the way while something is being drawn or moved.
    showDrawing(isDrawing) {
      paper.classList.toggle('is-drawing', isDrawing);
    },
    // Replaces the canvas and its controls when nothing can be drawn.
    showProblem(text) {
      paper.replaceChildren();
      for (const control of [...toolbar.children].slice(1)) control.remove();
      add(paper, 'p', 'problem', { textContent: text }).setAttribute('role', 'alert');
    },
  };
}
