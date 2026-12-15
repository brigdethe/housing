import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import './style.css';
import { exampleHouse } from './example.js';
import { changedParts, copyOutsideWalls, setRoof } from './edits.js';
import { createFilePicker, saveCopy } from './files.js';
import { createHistory } from './history.js';
import { createHouse } from './house.js';
import { isMenuOpen } from './menu.js';
import { ask, isAsking } from './messages.js';
import { buildHouse, disposeModel } from './model/building.js';
import { addNavigation } from './navigate.js';
import { keepPart } from './pick.js';
import { buildPlanMarks, disposePlanMarks } from './plan-marks.js';
import { createPreview } from './preview.js';
import { HouseFileError, createAutosave, serializeHouse } from './storage.js';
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
const history = createHistory(createHouse());
// `floor` is the one being drawn, and `shown` the floors that 3D shows: '1', '2' or 'both'.
const state = { house: history.current, floor: 0, shown: 'both', selection: null, tool: 'wall' };

const MESSAGES = {
  damaged: "Your last house couldn't be loaded, so this is a new one.",
  notSaving: "This browser isn't saving your house. Use Save a copy to keep it.",
  otherTab: 'Another tab changed this house, so it changed here too. Undo goes back to what you had.',
};
const ROOF_NAMES = { none: 'off', flat: 'a flat roof', gable: 'a gable roof', hip: 'a hip roof' };

const ui = createUI(document.querySelector('#app'), {
  onTool: chooseTool,
  onAction: (name) => tools.act(name),
  onUndo: () => step('undo'),
  onRedo: () => step('redo'),
  onFloor: (name) => (view.lift > 0 ? showOnly(name) : drawFloor(Number(name) - 1)),
  onRoof: chooseRoof,
  onFile: (name) => fileActions[name](),
  onExample: openExample,
  onCopyWalls: () => commit(copyOutsideWalls(state.house)),
  onLift: (lift) => view.setLift(lift),
  onAnimate: (lift) => view.animateLift(lift),
  onZoom: (factor) => view.zoomAt(factor),
  onFit: () => view.fit(),
});
let isLifted = false;
const view = createView(ui.mount, {
  onLift(lift) {
    if (lift > 0) tools.cancel();
    if (isLifted !== lift > 0) {
      isLifted = lift > 0;
      // Every lift starts with the whole house.
      showOnly('both');
    }
    ui.showLift(lift);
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
  onDragEnd: takeNewer,
});
let model = null;
// The house whose plan is drawn. While a part is moved, that is the one it would become.
let drawn = null;

const isFloorEmpty = ({ floors, stairs }, floor) => floors[floor].walls.length === 0 && (floor > 0 || stairs.length === 0);
const isEmpty = (house) => isFloorEmpty(house, 0) && isFloorEmpty(house, 1);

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

// Shows the floors someone chose, in the drawing and in 3D.
function showFloors() {
  const { house, floor } = state;
  const empty = ['1', '2'].filter((name) => isFloorEmpty(house, Number(name) - 1));
  // Never a blank canvas.
  if (empty.includes(state.shown)) state.shown = 'both';
  view.setModel(model, { floor, show: state.shown });
  showPlan(house);
  ui.showFloors({ chosen: isLifted ? state.shown : `${floor + 1}`, isLifted, isDrawingUpstairs: floor > 0, empty });
  ui.showRoof(house, state.shown);
  ui.showStart({
    isEmpty: isFloorEmpty(house, floor),
    hasExample: isEmpty(house),
    canCopy: floor > 0 && copyOutsideWalls(house) !== house,
  });
}

function showHouse(nextModel = buildHouse(history.current)) {
  state.selection = keepPart(state.house, history.current, state.selection);
  state.house = history.current;
  model = nextModel;
  drawn = null;
  showFloors();
  showSelection();
  ui.showHistory(history);
}

// A house's 3D model, or null when the house can't be drawn, flat or in 3D.
function tryToBuild(house) {
  try {
    for (const floor of [0, 1]) disposePlanMarks(buildPlanMarks({ house, floor }));
    return buildHouse(house);
  } catch {
    return null;
  }
}

// Starts afresh with a house: undo, the floor and the view all start over.
function startWith(house, nextModel) {
  tools.cancel();
  tools.clearSelection();
  history.reset(house);
  Object.assign(state, { floor: 0, shown: 'both' });
  showHouse(nextModel);
  view.fit();
}

let isSaving = true;
// The last house that was downloaded.
let copied = null;

// Says so once when saving stops working, and takes that back when it works again.
function save(house) {
  const worked = autosave.save(house);
  if (worked === isSaving) return;
  isSaving = worked;
  if (worked) ui.messages.hide('saving');
  else ui.messages.show('saving', MESSAGES.notSaving);
}

// Saves and shows the house after a step. Saving comes first, so nothing that goes wrong on
// the screen can lose the step. If another tab has saved a newer house meanwhile, that one
// stays saved and is taken over on top of the step.
function keepStep() {
  const newer = findNewer();
  if (!newer) save(history.current);
  ui.messages.hide('otherTab');
  showHouse();
  if (newer) takeOver(newer);
}

// Every change to the house ends up here. One that has no effect isn't a step.
function commit(house) {
  if (house === history.current) return;
  history.commit(house);
  keepStep();
}

// A different house that another tab saved since the last look, with its model, or null.
function findNewer() {
  const house = autosave.readNewer();
  if (!house || serializeHouse(house) === serializeHouse(history.current)) return null;
  const nextModel = tryToBuild(house);
  return nextModel && { house, nextModel };
}

// Takes over a house from another tab as one step. It isn't saved again, so tabs never answer
// each other's saves.
function takeOver({ house, nextModel }) {
  tools.cancel();
  tools.clearSelection();
  history.commit(house);
  showHouse(nextModel);
  ui.messages.show('otherTab', MESSAGES.otherTab);
}

// Looks for a newer house from another tab. During a drag that waits until it ends.
function takeNewer() {
  if (tools.isDragging) return;
  const newer = findNewer();
  if (newer) takeOver(newer);
}

// Makes sure that people see what Undo or Redo changed.
function showChange(before, after) {
  const { floors, roof } = changedParts(before, after);
  if (isLifted) {
    const isHidden = roof || floors.some((isChanged, floor) => isChanged && state.shown !== `${floor + 1}`);
    if (isHidden) showOnly('both');
  } else if (floors[1 - state.floor] && !floors[state.floor]) drawFloor(1 - state.floor);
  else if (roof && !floors[state.floor]) ui.messages.show('roof', `The roof is now ${ROOF_NAMES[after.roof]}.`, { isBrief: true });
}

// Undoes or redoes one step. During a drag it only stops the drag.
function step(way) {
  if (tools.cancel() || !(way === 'undo' ? history.canUndo : history.canRedo)) return;
  const before = history.current;
  history[way]();
  const after = history.current;
  keepStep();
  if (state.house === after) showChange(before, after);
}

function chooseTool(name) {
  tools.setTool(name);
  ui.showTool(name);
}

function showOnly(shown) {
  state.shown = shown;
  showFloors();
}

function drawFloor(floor) {
  if (floor === state.floor) return;
  tools.cancel();
  tools.clearSelection();
  state.floor = floor;
  if (floor > 0 && state.tool === 'stairs') {
    state.tool = 'wall';
    ui.showTool(state.tool);
  }
  drawn = null;
  showFloors();
}

// A roof only shows with both floors, so choosing one shows them.
function chooseRoof(roof) {
  if (roof !== 'none') showOnly('both');
  commit(setRoof(state.house, roof));
}

// Replaces the house for good. With something to lose, it asks first.
async function replaceHouse(house, nextModel) {
  const isAgreed = isEmpty(state.house) || await ask({
    title: 'Replace the current house?',
    text: "You can't undo this. To keep the house, cancel and choose Save a copy first.",
    agree: 'Replace',
  });
  if (!isAgreed) {
    if (nextModel) disposeModel(nextModel);
    return false;
  }
  save(house);
  startWith(house, nextModel);
  return true;
}

// On an empty canvas there is nothing to lose, so the example is a step like any other.
function openExample() {
  if (!isEmpty(state.house)) {
    replaceHouse(exampleHouse());
    return;
  }
  drawFloor(0);
  commit(exampleHouse());
  view.fit();
}

async function openFile(reading) {
  let house = null;
  let nextModel = null;
  try {
    house = await reading;
    nextModel = tryToBuild(house);
    if (!nextModel) throw new HouseFileError();
  } catch (problem) {
    if (!(problem instanceof HouseFileError)) throw problem;
    ui.messages.show('file', problem.message);
    return;
  }
  ui.messages.hide('file');
  await replaceHouse(house, nextModel);
}

// On an empty canvas this only goes back to the start. Undo and Redo stay, and so does
// whatever is stored, which may be a house that couldn't be read.
async function startNew() {
  if (isEmpty(state.house)) {
    tools.cancel();
    drawFloor(0);
    showOnly('both');
    view.fit();
  } else if (!await replaceHouse(createHouse())) return;
  // The canvas is for drawing again.
  view.animateLift(0);
}

const fileActions = {
  new: startNew,
  open: view && createFilePicker(openFile),
  save() {
    saveCopy(state.house);
    copied = state.house;
  },
  example: openExample,
};

const FIELDS = 'input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

function pressKey(event) {
  if (isMenuOpen() || isAsking()) return;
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

  // A saved house that can't be read or drawn is left alone until the next edit replaces it.
  const saved = autosave.load();
  const savedModel = saved.house && tryToBuild(saved.house);
  if (savedModel) startWith(saved.house, savedModel);
  else startWith(createHouse());
  const isDamaged = saved.house ? !savedModel : saved.problem && !autosave.isBlocked;
  if (isDamaged) ui.messages.show('damaged', MESSAGES.damaged);

  // News from other tabs can be missed while this one sleeps, so it also looks on waking up.
  window.addEventListener('storage', takeNewer);
  window.addEventListener('pageshow', takeNewer);
  document.addEventListener('visibilitychange', takeNewer);
  // Every step is saved at once. Only where that failed is there something to lose.
  window.addEventListener('pagehide', () => { if (!isSaving) save(state.house); });
  window.addEventListener('beforeunload', (event) => {
    if (!isSaving && state.house !== copied && !isEmpty(state.house)) event.preventDefault();
  });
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
    load: (house) => startWith(house),
    get selection() { return state.selection; },
    // The names of the parts the last redraw showed.
    get shownParts() { return model.children.filter(({ visible }) => visible).map(({ name }) => name); },
    setFloor: drawFloor,
  };
}
