import { setMaterial } from './materials.js';
import { setRoofSection } from './model/roof.js';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import './style.css';
import {studio} from './studio.js';

import { createDimensions } from './dimensions.js';
import { exampleHouse } from './example.js';
import { addFloor, changedParts, copyOutsideWalls, duplicateFloor, isFloorEmpty, removeTopFloor, setRoof } from './edits.js';
import { createFilePicker, saveCopy } from './files.js';
import { restoredHeights } from './heights.js';
import { createHistory } from './history.js';
import { createHouse } from './house.js';
import { isMenuOpen } from './menu.js';
import { ask, isAsking } from './messages.js';
import { buildHouse, disposeModel } from './model/building.js';
import { addNavigation } from './navigate.js';
import { keepPart } from './pick.js';
import { buildPlanMarks, disposePlanMarks } from './plan-marks.js';
import { createPreview } from './preview.js';
import { createOutsideControls } from './outside-controls.js';
import { partsOf } from './outside.js';
import { createPull } from './pull.js';
import { findOutlines } from './rooms.js';
import { createSaving } from './saving.js';
import { fitsFile, HouseFileError } from './storage.js';
import { createSupportFeedback } from './support-feedback.js';
import { createTools } from './tools.js';
import { createUI } from './ui.js';
import { createWalkControls } from './walk-controls.js';
import { createView } from './view.js';

const history = createHistory(createHouse());
// `floor` is the one being drawn, and `shown` the floors that 3D shows: '1', '2' or 'both'.
const state = { house: history.current, floor: 0, shown: 'both', selection: null, tool: 'wall' };

// Notices about a house, which go when another one replaces it.
const HOUSE_NOTICES = ['damaged', 'otherTab', 'file', 'roof', 'miss'];
const GRAPHICS_LOST = {
  saved: 'The browser stopped showing the drawing. Your house is saved. Reload the page to see it again.',
  unsaved: "The browser stopped showing the drawing, and your house isn't saved. Use Save a copy, then reload the page.",
};
let design;
let pull;
let outside;
const ROOF_NAMES = { none: 'off', flat: 'a flat roof', gable: 'a gable roof', hip: 'a hip roof' };

const ui = createUI(document.querySelector('#app'), {
  onTool: chooseTool,
  onAction: (name) => tools.act(name),
  onUndo: () => step('undo'),
  onRedo: () => step('redo'),
  onFloor: chooseFloor,
  onSettings: () => dimensions.settings(),
  onRoof: chooseRoof,
  onRoofSection: (key, style, pitch) => commit(setRoofSection(state.house, key, style, pitch)),
  onLocate: (section) => view.locateRoof(section),
  onFile: (name) => fileActions[name](),
  onExample: openExample,
  onCopyWalls: () => commit(copyOutsideWalls(state.house, state.floor)),
  onDuplicate: () => commit(duplicateFloor(state.house, state.floor)),
  onAdd: appendFloor,
  onRemove: removeFloor,
  onLift: (lift) => requestLift(lift, false),
  onAnimate: (lift) => requestLift(lift, true),
  onZoom: (factor) => view.zoomAt(factor),
  onFit: () => view.fit(),
  onInspect: (options) => {
    if ((options.gap || options.editRoof) && state.shown !== 'both') showOnly('both');
    else view.setModel(model, { floor: state.floor, show: state.shown, ...options });
  },
});
// Whether the house is seen in 3D. On its way down it already counts as a drawing.
let isLifted = false;
let lastLift = 0;
const view = createView(ui.mount, {
  onLift: followLift,
  onTurn: () => ui.messages.hide('turn'),
  onDraw() {
    dimensions.place();
    preview.place();
    support.place();
    design?.position();
    pull?.place();
    outside?.place();
  },
  onContext(isThere) {
    if (!isThere) walking.exit();
    if (isThere) ui.messages.hide('graphics');
    else ui.messages.show('graphics', saving.isSaving ? GRAPHICS_LOST.saved : GRAPHICS_LOST.unsaved);
  },
});
const walking = view && createWalkControls(ui, view);
const dimensions = view && createDimensions(ui, view, state, commit);
const preview = view && createPreview(view, ui);
const support = view && createSupportFeedback(view, ui, state);
const tools = view && createTools({
  view,
  state,
  commit,
  showPreview: (next, isPressed = false) => {
    showPlan(next?.house ?? state.house);
    preview.show(next, state.house);
    support.preview(next, isPressed);
    ui.showDrawing(isPressed && Boolean(next?.house || next?.walls?.length || next?.stairs));
  },
  showSelection,
  hitsRoomLabel: dimensions.hitsRoomLabel,
  onInvalid: (text) => ui.messages.show('miss', text, { isBrief: true }),
  onOverlap: support.duplicate,
  onDragEnd: () => saving.takeNewer(),
  onMiss: (type, isOnWall) => ui.messages.show('miss', isOnWall ? `This wall has no room for a ${type}.`
    : `${type === 'door' ? 'Doors' : 'Windows'} go in walls. Pick a spot on a wall.`, { isBrief: true }),
  onClickIn3D(event) {
    if (outside.tap(event)) ui.messages.hide('turn');
    else if (!pull.pick(event.clientX, event.clientY)) showTurning();
    else {
      outside.close();
      ui.messages.hide('turn');
    }
  },
});
let model = null;
// The house whose plan is drawn. While a part is moved, that is the one it would become.
let drawn = null;

const isEmpty = (house) => !house.stairs.length && !partsOf(house).length && house.floors.every((_, i) => isFloorEmpty(house, i));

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
  dimensions.update();
  const wall = selection?.kind === 'wall' && house.floors[selection.floor].walls.find(({ id }) => id === selection.id);
  ui.showTransforms(state);
  ui.showActions(['room', 'group'].includes(selection?.kind) ? null : opening ? opening.type : selection?.kind ?? null, Boolean(wall?.bearing));
  preview.showSelection(house, selection);
  design?.refresh();
}

// Shows the floors someone chose, in the drawing and in 3D.
function showFloors() {
  walking.exit();
  dimensions.reset();
  const { house, floor } = state;
  const empty = new Set(house.floors.flatMap((_, i) => isFloorEmpty(house, i) ? [String(i + 1)] : []));
  // Never a blank canvas.
  if (empty.has(state.shown) || Number(state.shown) > house.floors.length) state.shown = 'both';
  preview.configure(house.floors[floor]);
  const options = ui.inspection.sync(house.floors.length, state.shown, view.lift === 0);
  view.setModel(model, { floor, show: state.shown, ...options });
  showPlan(house);
  view.canvas.setAttribute('aria-label', isLifted ? '3D view of the house' : `House drawing, Floor ${floor + 1}`);
  ui.showFloors({ chosen: isLifted ? state.shown : `${floor + 1}`, isLifted, count: house.floors.length, empty });
  ui.showRoof(house, state.shown);
  const below = house.floors[floor - 1];
  const canCopy = below && isFloorEmpty(house, floor) && findOutlines(below.walls).length > 0;
  ui.showStart({
    isEmpty: isFloorEmpty(house, floor),
    hasExample: isEmpty(house),
    isLifted,
    canCopy,
    hasOpenWalls: floor > 0 && !canCopy && below.walls.length > 0,
  });
}

// Says how to turn the house, for a while. An empty canvas has a hint of its own.
function showTurning() {
  if (!isLifted || isEmpty(state.house)) return;
  ui.messages.show('turn', 'Drag to turn. Tap a wall to change its height.', { isBrief: true });
}

function requestLift(lift, animate) {
  const issue = support.first();
  if (lift && issue) {
    tools.cancel();
    drawFloor(issue.floor);
    support.explain();
    ui.showLift(0);
    view.fit();
    return false;
  }
  if (animate) view.animateLift(lift);
  else view.setLift(lift);
  return true;
}

function followLift(lift) {
  walking.exit();
  pull?.close();
  outside?.close();
  if (lift > 0) {
    tools.cancel();
    if (state.selection?.kind === 'group' || state.multi) tools.clearSelection();
  }
  const [wasLifted, wasFlat, isDown] = [isLifted, lastLift === 0, view.isLowering || lift < lastLift];
  isLifted = lift > 0 && !view.isLowering;
  lastLift = lift;
  // A floor that shows alone is the one to draw on the way down.
  if (isDown && state.shown !== 'both') drawFloor(Number(state.shown) - 1);
  // Every lift starts with the whole house.
  if (lift === 0) state.shown = 'both';
  if (isLifted !== wasLifted || wasFlat !== (lift === 0)) showFloors();
  if (!isLifted) ui.messages.hide('turn');
  if (wasFlat !== (lift === 0)) support.reset();
  ui.showLift(lift, view.isLowering);
  design?.onLift(lift);
}

function showHouse(nextModel = buildHouse(history.current, { previous: model })) {
  state.floor = Math.min(state.floor, history.current.floors.length - 1);
  state.selection = keepPart(state.house, history.current, state.selection);
  state.house = history.current;
  model = nextModel;
  drawn = null;
  support.load();
  if (support.first()) {
    state.shown = 'both';
    view.setLift(0);
  }
  if (isEmpty(state.house)) ui.messages.hide('turn');
  showFloors();
  showSelection();
  pull?.refresh();
  outside?.refresh();
  ui.showHistory(history);
}

// Shows a house in 3D while a wall is being pulled, before it is a step.
function showPulled(house) {
  model = buildHouse(house, { previous: model });
  view.setModel(model, {
    floor: state.floor, show: state.shown, ...ui.inspection.sync(house.floors.length, state.shown, false), hold: true,
  });
}

// A house's 3D model, or null when the house can't be drawn, flat or in 3D.
function tryToBuild(house) {
  try {
    for (const floor of house.floors.keys()) disposePlanMarks(buildPlanMarks({ house, floor }));
    return buildHouse(house);
  } catch {
    return null;
  }
}

const hideHouseNotices = () => HOUSE_NOTICES.forEach(ui.messages.hide);

// Starts afresh with a house: undo, the floor and the view all start over.
function startWith(house, nextModel) {
  tools.cancel();
  tools.resetClipboard();
  tools.clearSelection();
  hideHouseNotices();
  ui.inspection.sync(house.floors.length, 'both', true);
  history.reset(house);
  Object.assign(state, { floor: 0, shown: 'both' });
  showHouse(nextModel);
  if (design) chooseTool(isEmpty(house) ? 'wall' : 'select');
  view.fit();
}

const saving = view && createSaving({ history, tools, messages: ui.messages, tryToBuild, showHouse, startWith, isEmpty });

// Every change to the house ends up here. One that has no effect isn't a step.
function commit(house, autoFlipped = false) {
  if (house === history.current) return;
  if (!fitsFile(house)) {
    ui.messages.show('file', 'This change would exceed the house file limits.');
    return;
  }
  ui.messages.hide('miss');
  if (support.reject(house)) return;
  const restored = restoredHeights(history.current, house);
  history.commit(house);
  saving.keepStep();
  if (autoFlipped && house === state.house) {
    ui.messages.show('miss', 'Door flipped to swing clear.', { isBrief: true });
  } else if (restored && house === state.house) ui.messages.show('miss', restored, { isBrief: true });
}

// Makes sure that people see what Undo or Redo changed.
function showChange(before, after) {
  const { floors, roof } = changedParts(before, after);
  if (isLifted) {
    const isHidden = roof || floors.some((isChanged, floor) => isChanged && state.shown !== `${floor + 1}`);
    if (isHidden) showOnly('both');
  } else if (!floors[state.floor] && floors.some(Boolean)) drawFloor(floors.indexOf(true));
  else if (roof && !floors[state.floor]) ui.messages.show('roof', after.roofSections ? 'Roof sections changed.' : `The roof is now ${ROOF_NAMES[after.roof]}.`, { isBrief: true });
}

// Undoes or redoes one step. During a drag it only stops the drag.
function step(way) {
  if (tools.cancel() || pull.cancel() || outside.cancel() || !(way === 'undo' ? history.canUndo : history.canRedo)) return;
  const before = history.current;
  history[way]();
  const after = history.current;
  saving.keepStep();
  if (state.house === after) showChange(before, after);
}

function chooseTool(name) {
  ui.messages.hide('miss');
  tools.setTool(name);
  dimensions.reset();
  support.reset();
  ui.showTool(state.tool);
  design?.refresh();
}

function chooseFloor(name) {
  if (isLifted) {
    showOnly(name);
    return;
  }
  // On the way down "Both" still shows, but only one floor can be drawn.
  if (name === 'both') return;
  if (state.shown !== 'both') state.shown = name;
  drawFloor(Number(name) - 1);
}

function showOnly(shown) {
  if (shown !== state.shown) {
    pull?.close();
    outside?.letGo();
  }
  state.shown = shown;
  showFloors();
}

function drawFloor(floor) {
  if (floor === state.floor) return;
  tools.cancel();
  tools.clearSelection();
  state.floor = floor;
  support.reset();
  drawn = null;
  showFloors();
}

function appendFloor() {
  catchUp();
  const next = addFloor(state.house);
  commit(next);
  if (state.house !== next) return;
  view.setLift(0);
  drawFloor(next.floors.length - 1);
  if (!['wall', 'room'].includes(state.tool) && !(state.tool === 'select' && state.canPaste)) chooseTool('wall');
}

async function removeFloor() {
  if (catchUp()) return;
  const { house } = state;
  const top = house.floors.length - 1;
  if (!top) return;
  const stairs = house.stairs.some((s) => s.floor === top - 1);
  if (stairs || !isFloorEmpty(house, top)) {
    const agreed = await ask({
      title: `Remove Floor ${top + 1}?`,
      text: stairs ? 'This removes the floor and the stairs leading to it.' : 'This removes everything on the floor.',
      agree: 'Remove',
    });
    if (!agreed || catchUp() || house !== state.house) return;
  }
  commit(removeTopFloor(house));
}

// A roof only shows with all floors, so choosing one shows them.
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
  chooseTool('select');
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
    const [first] = state.house.floors;
    if (state.house.floors.length > 1 || first.wallHeight || first.wallThickness) commit(createHouse());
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
  templates: () => window.open('./templates/index.html', '_blank', 'noopener'),
};

const FIELDS = 'input:not([type="range"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

function pressKey(event) {
  if (view.walk && !((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase()))) return;
  if (isMenuOpen() || isAsking()) return;
  if (event.target.closest?.(FIELDS) || event.target.isContentEditable) return;
  if (event.key === 'Escape') {
    tools.cancel();
    if (pull.cancel() || outside.cancel()) return;
    pull.close();
    outside.close();
    support.reset();
    dimensions.reset();
    tools.clearSelection();
  }
  const hasModifier = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
  if (['Delete', 'Backspace'].includes(event.key) && !hasModifier && (pull.erase() || outside.erase() || tools.act('delete'))) event.preventDefault();
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (!event.shiftKey && (key === 'c' || key === 'v')) {
    if (tools.isDragging) return;
    if (key === 'v' && state.canPaste && !view.lift && state.tool !== 'select') chooseTool('select');
    if (tools.act(key === 'c' ? 'copy' : 'paste')) event.preventDefault();
    return;
  }
  const isRedo = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey);
  if (key !== 'z' && !isRedo) return;
  event.preventDefault();
  step(isRedo ? 'redo' : 'undo');
}

if (view) {
  addNavigation(view);
  // Panels that open from these need the room.
  document.addEventListener('click', ({ target }) => {
    if (!target.closest('.finish-zone, .inspection, .modeling') || target.closest('[aria-label="Cutaway"]')) return;
    pull.close();
    if (!target.closest('[aria-label="Outside"]')) outside.close();
  });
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
  pull = createPull({ ui, view, state, preview: showPulled, commit });
  outside = createOutsideControls({
    ui, view, state, preview: showPulled, commit,
    onPick: () => pull.close(),
    say: (text) => ui.messages.show('miss', text, { isBrief: true }),
  });
  design = studio({
    ui, view, state, tools, chooseTool,
    lift: () => requestLift(1, true),
    apply: (part, item) => commit(setMaterial(state.house, part, item)),
    walk() {
      ui.messages.hide('turn');
      pull.close();
      outside.close();
      walking.enter(state.house, state.shown === 'both' ? state.floor : Number(state.shown) - 1);
    },
    changeRoof: chooseRoof,
    openOutside() {
      // The ground belongs to Floor 1.
      if (!['both', '1'].includes(state.shown)) showOnly('both');
      outside.openPicker();
    },
  });
  if (!isEmpty(state.house)) chooseTool('select');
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
