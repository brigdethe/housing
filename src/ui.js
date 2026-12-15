const ICONS = {
  plus: '<path d="M10 4v12M4 10h12"/>',
  minus: '<path d="M4 10h12"/>',
  select: '<path d="M5 3l11 6.2-4.9 1.3L8.7 15.5z"/>',
  wall: '<path d="M4.5 14.5l11-9"/><circle cx="3.5" cy="15.3" r="1.5"/><circle cx="16.5" cy="4.7" r="1.5"/>',
  room: '<path d="M3.5 4.5h13v11h-13z"/>',
  door: '<path d="M6 17V3.5h8V17M3 17h14"/><circle cx="11.6" cy="10.4" r=".6"/>',
  window: '<path d="M4 3.5h12v13H4zM10 3.5v13M4 10h12"/>',
  stairs: '<path d="M3 16.5h3.6v-3.6h3.6V9.3h3.6V5.7h3.2"/>',
  erase: '<path d="M8.2 16 3.9 11.7a1.2 1.2 0 0 1 0-1.7l6.2-6.2a1.2 1.2 0 0 1 1.7 0l4.3 4.3a1.2 1.2 0 0 1 0 1.7L9.9 16zM7 6.9l6 6M8.2 16H17"/>',
  flip: '<path d="M10 3v14M7.5 6.5v7L3 13.5zM12.5 6.5v7l4.5 0z"/>',
  rotate: '<path d="M15.8 11.5a6 6 0 1 1-1.5-5.7L16 7.5M16 3.8v3.7h-3.7"/>',
  delete: '<path d="M3.5 5.5h13M8 5.5V3.5h4v2M5.5 5.5l.7 11h7.6l.7-11M8.5 8.5v5M11.5 8.5v5"/>',
  undo: '<path d="M7 4 3.5 7.5 7 11M4 7.5h8a4 4 0 0 1 0 8H8"/>',
  redo: '<path d="M13 4l3.5 3.5L13 11M16 7.5H8a4 4 0 0 0 0 8h4"/>',
  fit: '<path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4"/>',
};
// The toolbar's tools, in order, with what an empty canvas says about each. Their names are
// the ones createTools knows.
const TOOLS = [
  { name: 'select', label: 'Select', hint: 'Draw a wall first, then select it' },
  { name: 'wall', label: 'Wall', hint: 'Drag to draw a wall' },
  { name: 'room', label: 'Room', hint: 'Drag to draw a room' },
  { name: 'door', label: 'Door', hint: 'Draw a wall first, then add a door' },
  { name: 'window', label: 'Window', hint: 'Draw a wall first, then add a window' },
  { name: 'stairs', label: 'Stairs', hint: 'Pick a spot for the stairs' },
  { name: 'erase', label: 'Erase', hint: 'There is nothing to erase yet' },
];
// The buttons beside a selected part, by what it is. Their names are ones createTools acts on.
const ACTIONS = { flip: 'Flip', rotate: 'Rotate', delete: 'Delete' };
const PART_ACTIONS = { wall: ['delete'], door: ['flip', 'delete'], window: ['delete'], stairs: ['rotate', 'delete'] };
const STAIRS_ONLY_BELOW = 'Stairs start on Floor 1';
// How far each key moves the lift slider.
const KEY_STEPS = {
  ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.25, PageDown: -0.25,
};

function add(parent, tag, className, properties = {}) {
  const element = document.createElement(tag);
  element.className = className;
  Object.assign(element, properties);
  parent.append(element);
  return element;
}

const addButton = (parent, className, onclick, properties) =>
  add(parent, 'button', className, { type: 'button', onclick, ...properties });

const drawIcon = (icon) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICONS[icon]}</svg>`;

function addIconButton(parent, icon, label, onclick) {
  const button = addButton(parent, 'icon-button', onclick, { title: label });
  button.setAttribute('aria-label', label);
  button.innerHTML = drawIcon(icon);
  return button;
}

function addLabelledButton(parent, className, icon, label, onclick) {
  const button = addButton(parent, className, onclick, { title: label });
  button.innerHTML = drawIcon(icon);
  add(button, 'span', 'label', { textContent: label });
  return button;
}

function addGroup(parent, className, label) {
  const group = add(parent, 'div', className);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  return group;
}

// Call it when a focused control is about to go or stop working. Otherwise the page would
// lose its place for anyone using the keyboard.
function handFocus(from, to) {
  if (from.contains(document.activeElement)) to.focus();
}

// Builds the page round the canvas.
export function createUI(app, { onTool, onAction, onUndo, onRedo, onExample, onLift, onAnimate, onZoom, onFit }) {
  const toolbar = add(app, 'header', 'toolbar');
  add(toolbar, 'h1', 'app-name', { textContent: 'House builder' });
  const drawing = addGroup(toolbar, 'tools', 'Drawing tools');
  const tools = new Map(TOOLS.map(({ name, label }) =>
    [name, addLabelledButton(drawing, 'tool-button', name, label, () => onTool(name))]));
  const steps = addGroup(toolbar, 'steps', 'History');
  const undo = addIconButton(steps, 'undo', 'Undo', onUndo);
  const redo = addIconButton(steps, 'redo', 'Redo', onRedo);

  const paper = add(app, 'main', 'paper');
  const mount = add(paper, 'div', 'canvas');

  const start = add(paper, 'div', 'start');
  const hint = add(start, 'p', 'hint');
  addButton(start, 'start-button', onExample, { textContent: 'Open an example' });

  const lifting = addGroup(paper, 'panel lift', 'Lift');
  const flat = addButton(lifting, 'text-button', () => onAnimate(0), { textContent: 'Flat' });
  const track = add(lifting, 'div', 'slider');
  const slider = add(track, 'input', '', { type: 'range', min: 0, max: 1, step: 'any', value: 0 });
  slider.setAttribute('aria-label', 'Lift into 3D');
  const solid = addButton(lifting, 'text-button', () => onAnimate(1), { textContent: '3D' });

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

  function showLift(lift) {
    slider.value = lift;
    track.style.setProperty('--lift', lift);
    slider.setAttribute('aria-valuetext', lift === 0 ? 'Flat' : lift === 1 ? '3D' : `${Math.round(lift * 100)}% lifted`);
    flat.classList.toggle('is-current', lift === 0);
    solid.classList.toggle('is-current', lift === 1);
    paper.classList.toggle('is-lifted', lift > 0);
  }
  showLift(0);

  const bar = addGroup(paper, 'actions', 'Selected part');
  bar.hidden = true;
  const actions = Object.entries(ACTIONS).map(([name, label]) =>
    [name, addLabelledButton(bar, 'action-button', name, label, () => onAction(name))]);

  let currentTool = tools.get(TOOLS[0].name);

  return {
    mount,
    overlay,
    bar,
    controls: [lifting, zooming],
    showLift,
    showTool(name) {
      for (const [tool, button] of tools) button.setAttribute('aria-pressed', tool === name);
      hint.textContent = TOOLS.find((tool) => tool.name === name).hint;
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
    // The hint and the example, for an empty canvas.
    showStart(isShown) {
      if (!isShown) handFocus(start, currentTool);
      start.hidden = !isShown;
    },
    // Stairs can't be placed on Floor 2, and the button says why.
    showFloor(floor) {
      const stairs = tools.get('stairs');
      if (floor > 0) handFocus(stairs, currentTool);
      stairs.disabled = floor > 0;
      stairs.title = floor > 0 ? STAIRS_ONLY_BELOW : 'Stairs';
    },
    // The buttons for a selected part: 'wall', 'door', 'window', 'stairs' or null for nothing.
    showActions(type) {
      if (!type) handFocus(bar, currentTool);
      bar.hidden = !type;
      if (!type) return;
      bar.setAttribute('aria-label', `Selected ${type}`);
      for (const [name, button] of actions) button.hidden = !PART_ACTIONS[type].includes(name);
    },
    // Keeps the hint and the selection's buttons out of the way while something is being drawn or moved.
    showDrawing(isDrawing) {
      paper.classList.toggle('is-drawing', isDrawing);
    },
    // Replaces the canvas and its controls when nothing can be drawn.
    showProblem(text) {
      paper.replaceChildren();
      drawing.remove();
      steps.remove();
      add(paper, 'p', 'problem', { textContent: text }).setAttribute('role', 'alert');
    },
  };
}
