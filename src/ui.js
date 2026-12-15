const ICONS = {
  plus: '<path d="M10 4v12M4 10h12"/>',
  minus: '<path d="M4 10h12"/>',
  wall: '<path d="M4.5 14.5l11-9"/><circle cx="3.5" cy="15.3" r="1.5"/><circle cx="16.5" cy="4.7" r="1.5"/>',
  room: '<path d="M3.5 4.5h13v11h-13z"/>',
  undo: '<path d="M7 4 3.5 7.5 7 11M4 7.5h8a4 4 0 0 1 0 8H8"/>',
  redo: '<path d="M13 4l3.5 3.5L13 11M16 7.5H8a4 4 0 0 0 0 8h4"/>',
  fit: '<path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4"/>',
};
// The toolbar's tools, in order, with what an empty canvas says about each. Their names are
// the ones createTools knows.
const TOOLS = [
  { name: 'wall', label: 'Wall', hint: 'Drag to draw a wall' },
  { name: 'room', label: 'Room', hint: 'Drag to draw a room' },
];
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

// On narrow screens only the icon shows, and the label is still its name.
function addToolButton(parent, { name, label }, onclick) {
  const button = addButton(parent, 'tool-button', onclick, { title: label });
  button.innerHTML = drawIcon(name);
  add(button, 'span', 'tool-label', { textContent: label });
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
export function createUI(app, { onTool, onUndo, onRedo, onExample, onLift, onAnimate, onZoom, onFit }) {
  const toolbar = add(app, 'header', 'toolbar');
  add(toolbar, 'h1', 'app-name', { textContent: 'House builder' });
  const drawing = addGroup(toolbar, 'tools', 'Drawing tools');
  const tools = new Map(TOOLS.map((tool) => [tool.name, addToolButton(drawing, tool, () => onTool(tool.name))]));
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

  let currentTool = tools.get(TOOLS[0].name);

  return {
    mount,
    overlay,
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
    // Keeps the hint out of the way while something is being drawn.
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
