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
import { createSaving } from './saving.js';
import { HouseFileError } from './storage.js';
import { createTools } from './tools.js';
import { createUI } from './ui.js';
import { createView } from './view.js';

const history = createHistory(createHouse());
// `floor` is the one being drawn, and `shown` the floors that 3D shows: '1', '2' or 'both'.
const state = { house: history.current, floor: 0, shown: 'both', selection: null, tool: 'wall' };

// Notices about a house, which go when another one replaces it.
const HOUSE_NOTICES = ['damaged', 'otherTab', 'file', 'roof', 'miss'];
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
  onDragEnd: () => saving.takeNewer(),
  onMiss: (type, isOnWall) => ui.messages.show('miss', isOnWall ? `This wall has no room for a ${type}.`
    : `${type === 'door' ? 'Doors' : 'Windows'} go in walls. Pick a spot on a wall.`, { isBrief: true }),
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
  const canCopy = floor > 0 && copyOutsideWalls(house) !== house;
  ui.showStart({
    isEmpty: isFloorEmpty(house, floor),
    hasExample: isEmpty(house),
    isLifted,
    canCopy,
    hasOpenWalls: floor > 0 && !canCopy && house.floors[0].walls.length > 0,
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

const hideHouseNotices = () => HOUSE_NOTICES.forEach(ui.messages.hide);

// Starts afresh with a house: undo, the floor and the view all start over.
function startWith(house, nextModel) {
  tools.cancel();
  tools.clearSelection();
  hideHouseNotices();
  history.reset(house);
  Object.assign(state, { floor: 0, shown: 'both' });
  showHouse(nextModel);
  view.fit();
}

const saving = view && createSaving({ history, tools, messages: ui.messages, tryToBuild, showHouse, startWith, isEmpty });

// Every change to the house ends up here. One that has no effect isn't a step.
function commit(house) {
  if (house === history.current) return;
  ui.messages.hide('miss');
  history.commit(house);
  saving.keepStep();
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
  saving.keepStep();
  if (state.house === after) showChange(before, after);
}

function chooseTool(name) {
  ui.messages.hide('miss');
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

// Stops any drag and takes over a newer house from another tab, so that what shows is what
// would be replaced. Returns whether there was one.
function catchUp() {
  tools.cancel();
  return saving.takeNewer();
}

// Replaces the house for good. With something to lose, it asks first. Another tab can change
// the house while the question is open. Then it asks again, about the house that shows now.
// `isNews` says that the house which shows has only just come from another tab.
async function replaceHouse(house, nextModel, isNews = catchUp()) {
  let asked = null;
  while (!isEmpty(state.house) && state.house !== asked) {
    const news = asked || isNews ? 'Another tab has just changed this house. ' : '';
    asked = state.house;
    const isAgreed = await ask({
      title: 'Replace the current house?',
      text: `${news}You can't undo this. To keep the house, cancel and choose Save a copy first.`,
      agree: 'Replace',
    });
    if (!isAgreed) {
      if (nextModel) disposeModel(nextModel);
      return false;
    }
    catchUp();
  }
  saving.save(house);
  startWith(house, nextModel);
  return true;
}

// On an empty canvas there is nothing to lose, so the example is a step like any other.
function openExample() {
  const isNews = catchUp();
  if (!isEmpty(state.house)) {
    replaceHouse(exampleHouse(), undefined, isNews);
    return;
  }
  drawFloor(0);
  hideHouseNotices();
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
  const isNews = catchUp();
  if (isEmpty(state.house)) {
    drawFloor(0);
    showOnly('both');
    view.fit();
  } else if (!await replaceHouse(createHouse(), undefined, isNews)) return;
  // The canvas is for drawing again.
  view.animateLift(0);
}

const fileActions = {
  new: startNew,
  open: view && createFilePicker(openFile),
  save: () => saveCopy(state.house),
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
  saving.start(createHouse());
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
