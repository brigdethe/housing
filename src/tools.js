import {
  addOpening, addRoom, addStairs, addWall, flipDoor, moveOpening, moveStairs, moveWall, moveWallEnd, removePart, roomLines,
  rotateStairs, wallLines,
} from './edits.js';
import { LIMITS, SIZES, doorLines, findOpeningSlot, pointOnWall, stairFootprint, unit, wallLength } from './house.js';
import { snapPoint } from './snap.js';
import { JOIN, nearestOnLine } from './walls.js';

// Turns pointer actions on the canvas into edits. Nothing changes until a drag ends: on the
// way, `showPreview` gets what to draw, or null for nothing, and whether the pointer is
// pressed. Every part of what to draw is optional:
//   at       where the pointer lands, with the kind of thing it snapped to
//   walls    [a, b] lines that would be drawn
//   lengths  the lines that show their length, as { from, to, text }
//   opening  the door or window that would be placed, as { type, wall, offset, flip }
//   stairs   the stairs that would be placed
//   house    while a part is moved, the house as it would become
//   part     the part being moved or pointed at, in that house or else in the current one
//   cursor   how the pointer looks
// A part is { kind, id, floor }, where kind is 'opening', 'stairs' or 'wall'.

// How close things snap and how far from a part it can be picked, in screen pixels.
// Fingers are less exact.
const REACH = { touch: 18, other: 10 };
// Moving less than this is a click.
const STILL = { touch: 8, other: 4 };
const MAIN_BUTTON = 0;
const LENGTHS_SHOWN = 2;
const EPS = 1e-9;
const HALF_WALL = SIZES.wallThickness / 2;

export function formatFeet(feet) {
  const inches = Math.round(feet * 12);
  return `${Math.floor(inches / 12)}' ${inches % 12}"`;
}

const limited = (value) => Math.min(LIMITS.reach, Math.max(-LIMITS.reach, value));
const reachOf = (sizes, { pointerType }) => sizes[pointerType] ?? sizes.other;
const lengthOf = ([from, to]) => ({ from, to, text: formatFeet(wallLength({ a: from, b: to })) });
// Adding 0 turns -0 into 0.
const onGrid = (value) => Math.round(value / SIZES.grid) * SIZES.grid + 0;
const distance = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const isSamePoint = (p, q) => distance(p, q) <= JOIN;

// How far a point is from an opening: the space it takes in the wall or, for a door, the
// lines of its swing. Within `lineWidth` of those counts as on them, because they are thin,
// but not on the wall beside the door.
function gapToOpening(point, wall, opening, lineWidth) {
  const centre = pointOnWall(wall, opening.offset);
  const along = unit(wall.a, wall.b);
  const [x, z] = [point.x - centre.x, point.z - centre.z];
  const ahead = Math.abs(x * along.x + z * along.z) - SIZES[opening.type].width / 2;
  const aside = Math.abs(z * along.x - x * along.z) - HALF_WALL;
  const gap = Math.hypot(Math.max(ahead, 0), Math.max(aside, 0));
  if (opening.type !== 'door') return gap;
  const toLines = Math.min(...doorLines(wall, opening).map(([from, to]) => nearestOnLine(point, from, to).gap));
  return Math.min(gap, toLines <= lineWidth && aside > 0 ? 0 : toLines);
}

function gapToStairs(point, stairs) {
  const corners = stairFootprint(stairs);
  const [[left, right], [top, bottom]] = ['x', 'z'].map((axis) => {
    const values = corners.map((corner) => corner[axis]);
    return [Math.min(...values), Math.max(...values)];
  });
  return Math.hypot(Math.max(left - point.x, 0, point.x - right), Math.max(top - point.z, 0, point.z - bottom));
}

// The nearest of some parts within `tolerance`, or null. The first of equally near ones wins.
function nearestPart(parts, gapOf, tolerance) {
  let best = null;
  for (const part of parts) {
    const gap = gapOf(part);
    if (gap <= tolerance + EPS && (!best || gap < best.gap)) best = { part, gap };
  }
  return best?.part ?? null;
}

// Finds parts at a point: call it with a kind and how far from the point the part may be.
// With 0, the part has to be right under it.
function pickerAt(house, floor, point, tolerance) {
  const { walls, openings } = house.floors[floor];
  const wallOf = (opening) => walls.find(({ id }) => id === opening.wallId);
  const pick = (kind, parts, gapOf, reach) => {
    const part = nearestPart(parts, gapOf, reach);
    return part && { kind, id: part.id, floor };
  };
  // Walls and their ends count as being under any point of the wall's thickness.
  const kinds = {
    end(reach) {
      const end = nearestPart(walls.flatMap(({ a, b }) => [a, b]), (at) => distance(at, point), Math.max(reach, HALF_WALL));
      return end && { kind: 'end', point: { x: end.x, z: end.z }, floor };
    },
    opening: (reach) => pick('opening', openings, (opening) => gapToOpening(point, wallOf(opening), opening, tolerance / 4), reach),
    stairs: (reach) => pick('stairs', floor === 0 ? house.stairs : [], (stairs) => gapToStairs(point, stairs), reach),
    wall: (reach) => pick('wall', walls, ({ a, b }) => nearestOnLine(point, a, b).gap, Math.max(reach, HALF_WALL)),
  };
  return (kind, reach) => kinds[kind](reach);
}

// The part at a point that isn't a wall end. One right under the point comes before any that
// is only near.
function pickWhole(house, floor, point, tolerance) {
  const pick = pickerAt(house, floor, point, tolerance);
  return pick('opening', 0) ?? pick('stairs', 0) ?? pick('wall', 0)
    ?? pick('opening', tolerance) ?? pick('stairs', tolerance) ?? pick('wall', tolerance);
}

// The part at a point of the plan, or null: a wall end, else an opening, stairs or a wall,
// first right under the point and then near it. Wall ends come as { kind: 'end', point, floor }.
// They can be dragged but not selected.
export function pickPart(house, floor, point, tolerance) {
  const pick = pickerAt(house, floor, point, tolerance);
  // An end is always on its wall, so being near it has to come before being on the wall.
  return pick('end', 0) ?? pick('opening', 0) ?? pick('stairs', 0) ?? pick('end', tolerance)
    ?? pickWhole(house, floor, point, tolerance);
}

// The same part after the house changed, or null when it is gone or can't be told for sure.
// Openings and stairs keep their ids. Walls can join or split, and then an id stands for
// more or less than it did. So a wall that was moved has to be right at its new `ends`, and
// any other one where it was, unless no walls joined or split at all.
export function keepPart(before, after, part, ends) {
  if (!part) return null;
  const { kind, id, floor } = part;
  const find = (parts) => parts.find((other) => other.id === id);
  if (kind === 'stairs') return find(after.stairs) ? part : null;
  if (kind === 'opening') return find(after.floors[floor].openings) ? part : null;
  const [oldWalls, walls] = [before.floors[floor].walls, after.floors[floor].walls];
  const [old, wall] = [find(oldWalls), find(walls)];
  if (!old || !wall) return null;
  const oldIds = new Set(oldWalls.map((other) => other.id));
  const isSameSet = oldWalls.length === walls.length && walls.every((other) => oldIds.has(other.id));
  const [a, b] = ends ?? [old.a, old.b];
  const isInPlace = (isSamePoint(wall.a, a) && isSamePoint(wall.b, b)) || (isSamePoint(wall.a, b) && isSamePoint(wall.b, a));
  return isInPlace || (!ends && isSameSet) ? part : null;
}

// What the buttons beside the selection do.
const ACTIONS = {
  flip: (house, { kind, id, floor }) => (kind === 'opening' ? flipDoor(house, floor, id) : house),
  rotate: (house, { kind, id }) => (kind === 'stairs' ? rotateStairs(house, id) : house),
  delete: removePart,
};

export function createTools({ view, state, commit, showPreview, showSelection }) {
  // The pointer that is dragging, where it was pressed, its tool and what that tool remembers.
  let drag = null;
  // The pen or mouse that is pressed, even after its drag was cancelled.
  let held = null;

  // Where something was just placed or erased. Until the mouse moves on, what another click
  // there would do stays hidden, so it isn't taken for what the last one did.
  let resting = null;

  const wallsHere = () => state.house.floors[state.floor].walls;
  const toleranceOf = (event) => reachOf(REACH, event) / view.pixelsPerFoot;
  function pointOf(event) {
    const { x, z } = view.screenToPlan(event.clientX, event.clientY);
    return { x: limited(x), z: limited(z) };
  }

  // Where a point, by default the event's own, lands on the plan.
  function land(event, { from = null, raw = pointOf(event), without = [] } = {}) {
    // Floor 2 also snaps to Floor 1, which shows underneath.
    const walls = state.house.floors.slice(0, state.floor + 1).flatMap((floor) => floor.walls)
      .filter((wall) => !without.includes(wall));
    return snapPoint(raw, walls, { tolerance: toleranceOf(event), from });
  }

  // Draws from one point to another. `lines` gives the walls `add` would draw, the first
  // ones being those that show a length.
  function drawingTool({ add, lines, straightens }) {
    // Close to where it was pressed, a drag ends where it started, so a click can't join two
    // things that are near each other.
    const endOf = (event) => (isStill(event) ? drag.start : land(event, { from: straightens ? drag.start : null }));
    return {
      hover: (event) => ({ at: land(event), walls: [], lengths: [] }),
      press: (event) => ({ start: land(event) }),
      move(event) {
        const at = endOf(event);
        const walls = lines(drag.start, at);
        return { at, walls, lengths: walls.slice(0, LENGTHS_SHOWN).map(lengthOf) };
      },
      release: (event) => ({ house: add(state.house, state.floor, drag.start, endOf(event)) }),
      showsNext: true,
    };
  }

  // Acts on one spot: wherever the pointer is let go. `find` gives what is there, or null.
  const spotTool = ({ find, show, change }) => ({
    hover: (event) => show(find(event)),
    press: () => ({}),
    move: (event) => show(find(event)),
    release(event) {
      const found = find(event);
      return { house: found ? change(found) : state.house };
    },
  });

  // The walls near a point, the nearest first, each with how far along it the point is.
  function wallsNear(point, tolerance) {
    return wallsHere()
      .map((wall) => ({ wall, ...nearestOnLine(point, wall.a, wall.b) }))
      .filter(({ gap }) => gap <= Math.max(tolerance, HALF_WALL) + EPS)
      .sort((p, q) => p.gap - q.gap);
  }

  function findSlot(event, type) {
    for (const { wall, along } of wallsNear(pointOf(event), toleranceOf(event))) {
      const offset = findOpeningSlot(state.house.floors[state.floor], wall.id, type, onGrid(along));
      if (offset !== null) return { type, wall, offset, flip: false };
    }
    return null;
  }
  const openingTool = (type) => spotTool({
    find: (event) => findSlot(event, type),
    show: (opening) => opening && { opening },
    change: ({ wall, offset }) => addOpening(state.house, state.floor, type, wall.id, offset),
  });

  // What dragging each kind of part does. Each gets the part, how far the pointer moved and
  // the event, and gives the `key` of the place it would go to, the `edit` that takes it
  // there, and what to show: the moved wall's `ends`, the point `at` which an end lands and
  // the `lines` that show their length.
  const moves = {
    stairs({ id }, by) {
      const from = state.house.stairs.find((stairs) => stairs.id === id);
      const to = { x: onGrid(from.x + by.x), z: onGrid(from.z + by.z) };
      return { key: `${to.x},${to.z}`, edit: () => moveStairs(state.house, id, to) };
    },

    // An opening slides along its wall, or goes to another wall the pointer is over.
    opening({ id }, by, event) {
      const data = state.house.floors[state.floor];
      const opening = data.openings.find((other) => other.id === id);
      const own = data.walls.find((wall) => wall.id === opening.wallId);
      const centre = pointOnWall(own, opening.offset);
      const { along } = nearestOnLine({ x: centre.x + by.x, z: centre.z + by.z }, own.a, own.b);
      const near = wallsNear(pointOf(event), toleranceOf(event));
      const ownGap = near.find(({ wall }) => wall === own)?.gap ?? Infinity;
      const other = near.find(({ wall, gap, along: there }) => gap < ownGap - EPS
        && findOpeningSlot(data, wall.id, opening.type, onGrid(there), id) !== null);
      // Counted from where it is, so an opening that is off the grid doesn't jump.
      const offset = other ? onGrid(other.along) : opening.offset + onGrid(along - opening.offset);
      const wallId = (other?.wall ?? own).id;
      return { key: `${wallId},${offset}`, edit: () => moveOpening(state.house, state.floor, id, wallId, offset) };
    },

    // A wall only goes sideways, so the walls joined to it stay in line.
    wall({ id }, by) {
      const { a, b } = wallsHere().find((wall) => wall.id === id);
      const along = unit(a, b);
      const aside = onGrid(by.z * along.x - by.x * along.z);
      const [dx, dz] = [-along.z * aside, along.x * aside];
      const ends = [a, b].map(({ x, z }) => ({ x: x + dx, z: z + dz }));
      return { key: aside, edit: () => moveWall(state.house, state.floor, id, dx, dz), ends };
    },

    // All walls that meet at an end follow it. `id` is the one that was pressed.
    end({ point, id }, by, event) {
      const moving = wallsHere().filter(({ a, b }) => isSamePoint(a, point) || isSamePoint(b, point))
        .sort((p, q) => (q.id === id) - (p.id === id));
      const fars = moving.map(({ a, b }) => (isSamePoint(a, point) ? b : a));
      const raw = { x: limited(point.x + by.x), z: limited(point.z + by.z) };
      const at = land(event, { from: fars[0], raw, without: moving });
      return {
        key: `${at.x},${at.z}`,
        edit: () => moveWallEnd(state.house, state.floor, point, { x: at.x, z: at.z }),
        ends: [fars[0], at],
        at,
        lines: fars.slice(0, LENGTHS_SHOWN).map((far) => [far, at]),
      };
    },
  };

  // The house as the drag would leave it, and what to show with it.
  function moveDragged(event) {
    const now = pointOf(event);
    const grip = drag.grip;
    let target = moves[grip.kind](grip, { x: now.x - drag.from.x, z: now.z - drag.from.z }, event);
    // Only a new place needs another edit.
    if (target.key !== drag.key) Object.assign(drag, { key: target.key, house: target.edit() });
    // Refused or without effect: the part is back where it was.
    if (drag.house === state.house) {
      const [far] = target.ends ?? [];
      target = grip.kind === 'end'
        ? { at: { ...grip.point, kind: 'end' }, lines: target.lines.map(([from]) => [from, grip.point]), ends: [far, grip.point] }
        : {};
    }
    const part = keepPart(state.house, drag.house, drag.part, target.ends);
    return { house: drag.house, part, target };
  }

  const selectTool = {
    hover: (event) => ({ cursor: pickAt(event) ? 'move' : 'default' }),

    press(event) {
      const point = pointOf(event);
      const picked = pickAt(event);
      const part = picked && pickWhole(state.house, state.floor, point, toleranceOf(event));
      if (picked?.kind !== 'end') return { from: point, part, grip: picked, clicked: part };
      // A click on a wall end selects the part there. A drag moves the end of the nearest wall.
      const [{ wall }] = wallsNear(point, toleranceOf(event)).filter(({ wall: { a, b } }) =>
        isSamePoint(a, picked.point) || isSamePoint(b, picked.point));
      return {
        from: point, part: { kind: 'wall', id: wall.id, floor: state.floor }, grip: { ...picked, id: wall.id }, clicked: part,
      };
    },

    move(event) {
      if (!drag.hasMoved || !drag.part) return { cursor: drag.part ? 'move' : 'default' };
      const { house, part, target } = moveDragged(event);
      const preview = { house, part, cursor: 'move' };
      if (target.at) Object.assign(preview, { at: target.at, lengths: target.lines.map(lengthOf) });
      // A wall that would join another one still shows where it goes.
      if (!part && target.ends) preview.walls = [target.ends];
      return preview;
    },

    release(event) {
      if (!drag.hasMoved) return { house: state.house, selection: drag.clicked };
      if (!drag.part) return { house: state.house };
      const { house, part } = moveDragged(event);
      return { house, selection: part };
    },
    showsNext: true,
  };
  const pickAt = (event) => pickPart(state.house, state.floor, pointOf(event), toleranceOf(event));

  // What each tool does, flat and with the main button. `hover` and `move` return the preview
  // before pressing and during a drag, and `press` what the drag has to remember. `release`
  // returns the changed house, and the new selection if there is one to change.
  // With `showsNext`, letting go shows at once what the next press would do.
  const tools = {
    wall: drawingTool({ add: addWall, lines: wallLines, straightens: true }),
    room: drawingTool({ add: addRoom, lines: roomLines, straightens: false }),
    door: openingTool('door'),
    window: openingTool('window'),
    stairs: spotTool({
      // Stairs always start on Floor 1.
      find: (event) => (state.floor === 0 ? pointOf(event) : null),
      show: (point) => point && { stairs: { x: onGrid(point.x), z: onGrid(point.z), turn: 0 } },
      change: (point) => addStairs(state.house, point),
    }),
    erase: spotTool({
      find: (event) => pickWhole(state.house, state.floor, pointOf(event), toleranceOf(event)),
      show: (part) => part && { part },
      change: (part) => removePart(state.house, part),
    }),
    select: selectTool,
  };

  const isNear = (event, { x, y }) => Math.hypot(event.clientX - x, event.clientY - y) < reachOf(STILL, event);
  const isStill = (event) => isNear(event, drag);

  function watchHeld({ pointerType, pointerId, buttons }) {
    if (pointerType !== 'touch') held = buttons === 0 ? null : pointerId;
  }
  function letGo({ pointerId }) {
    if (pointerId === held) held = null;
  }

  // Before pressing, a mouse or a pen shows what it would do.
  function showHover(event) {
    if (resting && isNear(event, resting)) {
      showPreview(null);
      return;
    }
    resting = null;
    const isHovering = event.pointerType !== 'touch' && event.buttons === 0 && view.lift === 0;
    showPreview((isHovering && tools[state.tool]?.hover(event)) || null);
  }

  function select(part) {
    state.selection = part;
    showSelection();
  }

  // Stops a drag without changing anything. Returns whether there was one.
  function cancel() {
    const wasDragging = drag !== null;
    drag = null;
    showPreview(null);
    return wasDragging;
  }

  return {
    setTool(name) {
      cancel();
      if (name !== state.tool) select(null);
      state.tool = name;
      if (name in tools) view.animateLift(0);
    },
    cancel,
    clearSelection: () => select(null),

    // Changes the selection as one of its buttons says. Returns whether it could be used.
    act(name) {
      const part = state.selection;
      if (!part || drag || view.lift > 0) return false;
      commit(ACTIONS[name](state.house, part));
      return true;
    },

    pointerDown(event) {
      const isTouch = event.pointerType === 'touch';
      // A hand resting on the screen doesn't disturb a pen.
      if (isTouch && held !== null) return;
      watchHeld(event);
      // A second finger means a pinch, and a pen takes over from a resting hand.
      if (drag) cancel();
      const tool = tools[state.tool];
      const isFirst = !isTouch || event.isPrimary;
      if (!tool || !isFirst || event.button !== MAIN_BUTTON || view.lift > 0) return;
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, tool, hasMoved: false, ...tool.press(event) };
      showPreview(tool.move(event), true);
    },

    pointerMove(event) {
      watchHeld(event);
      if (!drag) showHover(event);
      else if (event.pointerId === drag.pointerId) {
        drag.hasMoved ||= !isStill(event);
        showPreview(drag.tool.move(event), true);
      }
    },

    pointerUp(event) {
      letGo(event);
      if (event.pointerId !== drag?.pointerId) return;
      drag.hasMoved ||= !isStill(event);
      const { tool } = drag;
      const { house, selection } = tool.release(event);
      drag = null;
      commit(house);
      if (selection !== undefined) select(selection);
      resting = tool.showsNext ? null : { x: event.clientX, y: event.clientY };
      showHover(event);
    },

    // The browser took the pointer away.
    pointerCancel(event) {
      letGo(event);
      if (event.pointerId === drag?.pointerId) cancel();
    },

    // The pointer is no longer over the canvas.
    pointerLeave(event) {
      letGo(event);
      if (!drag) showPreview(null);
    },
  };
}
