import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import './style.css';
import { exampleHouse } from './example.js';
import { createHistory } from './history.js';
import { createHouse } from './house.js';
import { buildHouse } from './model/building.js';
import { addNavigation } from './navigate.js';
import { keepPart } from './pick.js';
import { buildPlanMarks } from './plan-marks.js';
import { createPreview } from './preview.js';
import { createAutosave } from './storage.js';
import { createTools } from './tools.js';
import { createUI } from './ui.js';
import { createView } from './view.js';

// Some browsers refuse even to hand over the storage. Autosave then reports a problem.
function findStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const autosave = createAutosave(findStorage());
// A saved house that can't be read is left alone until the next edit replaces it.
const history = createHistory(autosave.load().house ?? createHouse());
const state = { house: history.current, floor: 0, selection: null, tool: 'wall' };

const ui = createUI(document.querySelector('#app'), {
  onTool: chooseTool,
  onAction: (name) => tools.act(name),
  onUndo: () => step('undo'),
  onRedo: () => step('redo'),
  onExample: openExample,
  onLift: (lift) => view.setLift(lift),
  onAnimate: (lift) => view.animateLift(lift),
  onZoom: (factor) => view.zoomAt(factor),
  onFit: () => view.fit(),
});
const view = createView(ui.mount, {
  onLift: (lift) => {
    ui.showLift(lift);
    if (lift > 0) tools.cancel();
  },
  onDraw: () => preview.place(),
});
const preview = view && createPreview(view, ui);
const tools = view && createTools({
  view,
  state,
  commit,
  showPreview: (next, isPressed = false) => {
    showPlan(next?.house ?? state.house);
    preview.show(next, state.house);
    ui.showDrawing(isPressed && Boolean(next?.house || next?.walls?.length || next?.stairs));
  },
  showSelection,
});
// The house whose plan is drawn. While a part is moved, that is the one it would become.
let drawn = null;

const isEmpty = ({ floors, stairs }) => stairs.length === 0 && floors.every(({ walls }) => walls.length === 0);

// Draws the plan of a house. Only the current one has a 3D model, which takes much longer to
// build, so any other one gets its walls from the marks.
function showPlan(house) {
  if (house === drawn) return;
  drawn = house;
  view.setMarks(buildPlanMarks({ house, floor: state.floor, hasWalls: house !== state.house }));
}

function showSelection() {
  const { house, selection } = state;
  const opening = selection?.kind === 'opening' && house.floors[selection.floor].openings.find(({ id }) => id === selection.id);
  ui.showActions(opening ? opening.type : selection?.kind ?? null);
  preview.showSelection(house, selection);
}

function showHouse() {
  state.selection = keepPart(state.house, history.current, state.selection);
  state.house = history.current;
  view.setModel(buildHouse(state.house), { floor: state.floor });
  drawn = null;
  showPlan(state.house);
  showSelection();
  ui.showHistory(history);
  ui.showStart(isEmpty(state.house));
}

// Every change to the house ends up here. One that has no effect isn't a step.
function commit(house) {
  if (house === history.current) return;
  history.commit(house);
  showHouse();
  autosave.save(house);
}

// Undoes or redoes one step. During a drag it only stops the drag.
function step(way) {
  if (tools.cancel() || !(way === 'undo' ? history.canUndo : history.canRedo)) return;
  history[way]();
  showHouse();
  autosave.save(state.house);
}

function chooseTool(name) {
  tools.setTool(name);
  ui.showTool(name);
}

function showFloor(floor) {
  tools.cancel();
  tools.clearSelection();
  state.floor = floor;
  // Before its button is turned off, so the keyboard focus has somewhere to go.
  if (floor > 0 && state.tool === 'stairs') {
    state.tool = 'wall';
    ui.showTool(state.tool);
  }
  ui.showFloor(floor);
  showHouse();
}

function openExample() {
  tools.cancel();
  tools.clearSelection();
  commit(exampleHouse());
  view.fit();
}

const FIELDS = 'input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

function pressKey(event) {
  if (event.target.closest?.(FIELDS)) return;
  if (event.key === 'Escape') {
    tools.cancel();
    tools.clearSelection();
  }
  const hasModifier = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
  if (['Delete', 'Backspace'].includes(event.key) && !hasModifier && tools.act('delete')) event.preventDefault();
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  const isRedo = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey);
  if (key !== 'z' && !isRedo) return;
  event.preventDefault();
  step(isRedo ? 'redo' : 'undo');
}

if (view) {
  addNavigation(view);
  const { canvas } = view;
  canvas.addEventListener('pointerdown', tools.pointerDown);
  canvas.addEventListener('pointermove', tools.pointerMove);
  canvas.addEventListener('pointerup', tools.pointerUp);
  canvas.addEventListener('pointerleave', tools.pointerLeave);
  canvas.addEventListener('pointercancel', tools.pointerCancel);
  // Also follows every pointerup, when there is no drag left to cancel.
  canvas.addEventListener('lostpointercapture', tools.pointerCancel);
  window.addEventListener('blur', tools.cancel);
  window.addEventListener('keydown', pressKey);
  ui.showTool(state.tool);
  showHouse();
  view.fit();
} else {
  ui.showProblem('This page needs 3D graphics, and this browser has them turned off.');
}

// For the browser tests. Builds leave this out.
if (import.meta.env.DEV) {
  window.houseBuilder = {
    get house() { return state.house; },
    get view() { return view; },
    get lift() { return view.lift; },
    commit,
    // Starts afresh with a house, without saving it.
    load(house) {
      tools.clearSelection();
      history.reset(house);
      showFloor(0);
      view.fit();
    },
    get selection() { return state.selection; },
    setFloor: showFloor,
  };
}
