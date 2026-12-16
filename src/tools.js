import {
  addBalcony, addColumn, moveAccessory, toggleBearing,
  moveRoom, addOpening, addRoom, addStairs, addWall, flipDoor, moveOpening, moveStairs, moveWall, moveWallEnd, removePart, roomLines,
  isStairSpotTaken, rotateStairs, stairsAt, wallLines,
} from './edits.js';
import { members, toggleMember, transform } from './transforms.js';
import { spaces, inside } from './spaces.js';
import { preferFlip } from './geometry.js';
import { accessoryList, LIMITS, SIZES, distance, findOpeningSlot, onGrid, pointOnWall, unit, wallLength } from './house.js';
import { keepPart, pickPart, pickWhole } from './pick.js';
import { looseEndsBeside, snapPoint, snapRoom } from './snap.js';
import { isSamePoint, nearestOnLine } from './walls.js';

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
// Parts are as in pick.js.

// How close things snap and how far from a part it can be picked, in screen pixels.
// Fingers are less exact.
const REACH = { touch: 18, other: 10 };
// Moving less than this is a click.
const STILL = { touch: 8, other: 4 };
const MAIN_BUTTON = 0;
const LENGTHS_SHOWN = 2;
const EPS = 1e-9;


export function formatFeet(feet) {
  const inches = Math.round(feet * 12);
  return `${Math.floor(inches / 12)}' ${inches % 12}"`;
}

const limited = (value) => Math.min(LIMITS.reach, Math.max(-LIMITS.reach, value));
const reachOf = (sizes, { pointerType }) => sizes[pointerType] ?? sizes.other;
const lengthOf = ([from, to]) => {
  const feet = distance(from, to);
  const wholeInches = Math.abs(feet * 12 - Math.round(feet * 12)) < 1e-5;
  return { from, to, text: wholeInches ? formatFeet(feet) : Number(feet.toFixed(6)) + ' ft' };
};

// What the buttons beside the selection do.
const ACTIONS = {
  bearing: (house, { floor, id }) => toggleBearing(house, floor, id),
  flip: (house, { kind, id, floor }) => (kind === 'opening' ? flipDoor(house, floor, id) : house),
  rotate: (house, { kind, id }) => (kind === 'stairs' ? rotateStairs(house, id) : house),
  delete: removePart,
};

// `onDragEnd` runs after every drag, however it ended. `onMiss` gets 'door' or 'window' when
// one can't go where someone put it, and whether there was a wall, which then has no room.
// `onClickIn3D` runs after a click on the canvas while nothing can be drawn there.
export function createTools({
  view, state, commit, onInvalid = () => {}, showPreview, showSelection, onOverlap = () => {}, onDragEnd = () => {}, onMiss = () => {}, onClickIn3D = () => {},
}) {
  // The pointer that is dragging, where it was pressed, its tool and what that tool remembers.
  let drag = null;
  let clipboard = null;
  // The pen or mouse that is pressed, even after its drag was cancelled.
  let held = null;

  // Where the main button or a finger went down in 3D, until it moves.
  let pressedIn3D = null;

  // Where something was just placed or erased. Until the mouse moves on, what another click
  // there would do stays hidden, so it isn't taken for what the last one did.
  let resting = null;

  const thickness = () => state.house.floors[state.floor].wallThickness ?? SIZES.wallThickness;
  const wallsHere = () => state.house.floors[state.floor].walls;
  // Each upper floor also snaps to the one below, which shows underneath.
  const guidesHere = () => (state.floor > 0 ? state.house.floors[state.floor - 1].walls : []);
  const toleranceOf = (event) => reachOf(REACH, event) / view.pixelsPerFoot;
  function pointOf(event) {
    const { x, z } = view.screenToPlan(event.clientX, event.clientY);
    return { x: limited(x), z: limited(z) };
  }

  // Where a point, by default the event's own, lands on the plan.
  function land(event, { from = null, starts, raw = pointOf(event), without = [] } = {}) {
    const walls = wallsHere().filter((wall) => !without.includes(wall));
    return snapPoint(raw, walls, { tolerance: toleranceOf(event), from, starts, guides: guidesHere(), thickness: thickness() });
  }

  // Moves the loose ends that `lines` would only seem to touch, so that they join them.
  const joinEnds = (house, lines, walls) => looseEndsBeside(lines, walls, thickness())
    .reduce((next, { from, to }) => moveWallEnd(next, state.floor, from, to), house);

  // The house after an `edit` that takes walls to `lines`, with loose ends beside them joined.
  // `moving` are the walls it moves.
  function editWithEnds(lines, edit, moving = []) {
    const ready = joinEnds(state.house, lines, wallsHere().filter((wall) => !moving.includes(wall)));
    const house = edit(ready);
    // Now for the ends of walls that moved, and of pieces that the lines cut off.
    return house === ready ? state.house : joinEnds(house, lines, house.floors[state.floor].walls);
  }

  // Draws from one point to another. `lines` gives the walls `add` would draw, the first
  // ones being those that show a length. `settle` can still move both points.
  function drawingTool({ add, lines, straightens, settle = (start, at) => [start, at] }) {
    function place(event) {
      // Close to where it was pressed, a drag ends where it started, so a click can't join two
      // things that are near each other.
      if (isStill(event)) return { at: drag.start, ends: [drag.start, drag.start], walls: [] };
      const landed = land(event, { from: straightens ? drag.start : null });
      if (state.exact) {
        const start = drag.start;
        const { length, width, depth } = state.exact;
        const end = length ? pointOnWall({ a: start, b: landed }, length) : {
          x: start.x + (landed.x < start.x ? -width : width),
          z: start.z + (landed.z < start.z ? -depth : depth),
        };
        return { at: { ...end, kind: 'grid' }, ends: [start, end], walls: lines(start, end) };
      }
      const ends = settle(drag.start, landed);
      const isMoved = !isSamePoint(ends[1], landed);
      return { at: { ...ends[1], kind: isMoved ? 'wall' : landed.kind }, ends, walls: lines(...ends) };
    }
    return {
      hover: (event) => ({ at: land(event), walls: [], lengths: [] }),
      press: (event) => ({ start: land(event) }),
      move(event) {
        const { at, walls } = place(event);
        const stretched = state.exact ? [] : looseEndsBeside(walls, wallsHere(), thickness()).map(({ far, to }) => [far, to]);
        return { at, walls: [...walls, ...stretched], lengths: walls.slice(0, LENGTHS_SHOWN).map((line, i) =>
          ({ ...lengthOf(line), label: straightens ? 'Length' : ['Width', 'Depth'][i] })) };
      },
      release(event) {
        const { ends, walls } = place(event);
        if (state.exact && drag.hasMoved) {
          const house = add(state.house, state.floor, ...ends);
          const data = house.floors[state.floor];
          const matches = straightens
            ? data.walls.some((wall) => distance(wall.a, ends[0]) < 1e-6 && distance(wall.b, ends[1]) < 1e-6)
            : spaces(data).some(({ corners }) => corners.length === 4 &&
              walls.every(([a]) => corners.some((p) => distance(a, p) < 1e-6)));
          if (house === state.house || !walls.length || !matches || data.openings.length < state.house.floors[state.floor].openings.length) {
            onInvalid('That size won’t fit here. Try a clear spot or another size.');
            return { house: state.house };
          }
          return { house };
        }
        return { house: editWithEnds(walls, (house) => add(house, state.floor, ...ends)) };
      },
      showsNext: true,
    };
  }

  // Acts on one spot: wherever the pointer is let go. `find` gives what is there, or null,
  // and then `miss` runs.
  const spotTool = ({ find, show, change, miss = () => {} }) => ({
    hover: (event) => show(find(event)),
    press: () => ({}),
    move: (event) => show(find(event)),
    release(event) {
      const found = find(event);
      if (!found) miss(event);
      return { house: found ? change(found) : state.house, autoFlipped: found?.type === 'door' && found.flip };
    },
  });

  // The walls near a point, the nearest first, each with how far along it the point is.
  function wallsNear(point, tolerance) {
    return wallsHere()
      .map((wall) => ({ wall, ...nearestOnLine(point, wall.a, wall.b) }))
      .filter(({ gap }) => gap <= Math.max(tolerance, thickness() / 2) + EPS)
      .sort((p, q) => p.gap - q.gap);
  }

  function findSlot(event, type) {
    for (const { wall, along } of wallsNear(pointOf(event), toleranceOf(event))) {
      const offset = findOpeningSlot(state.house.floors[state.floor], wall.id, type, onGrid(along));
      if (offset !== null) {
        const slot = { type, wall, offset, flip: false };
        slot.flip = preferFlip(wallsHere(), wall, slot, thickness(), state.house.floors[state.floor].columns);
        return slot;
      }
    }
    return null;
  }
  const openingTool = (type) => spotTool({
    find: (event) => findSlot(event, type),
    show: (opening) => opening && { opening },
    change: ({ wall, offset, flip }) => {
      const house = addOpening(state.house, state.floor, type, wall.id, offset);
      if (!flip || house === state.house) return house;
      return flipDoor(house, state.floor, house.floors[state.floor].openings.at(-1).id);
    },
    // Without any walls, the canvas already says what to do.
    miss: (event) => wallsHere().length > 0 && onMiss(type, wallsNear(pointOf(event), toleranceOf(event)).length > 0),
  });

  // What dragging each kind of part does. Each gets the part, how far the pointer moved and
  // the event, and gives the `key` of the place it would go to, the `edit` that takes it
  // there, and what to show: the moved wall's `ends`, the point `at` which an end lands and
  // the `lines` that show their length.
  function moveBox(part, by) {
    const dx = onGrid(by.x), dz = onGrid(by.z);
    return { key: [dx, dz].join(','), edit: () => moveAccessory(state.house, part, dx, dz) };
  }
  const moves = {
    column: moveBox,
    balcony: moveBox,
    group(part, by) {
      const dx = onGrid(by.x), dz = onGrid(by.z);
      return { key: [dx, dz].join(','), edit: () => transform(state.house, part, 'move', { dx, dz }) };
    },
    room({ id }, by) {
      const dx = onGrid(by.x);
      const dz = onGrid(by.z);
      return { key: [dx, dz].join(','), edit: () => moveRoom(state.house, state.floor, id, dx, dz) };
    },
    stairs({ id }, by) {
      const from = state.house.stairs.find((stairs) => stairs.id === id);
      const to = { x: onGrid(from.x + by.x), z: onGrid(from.z + by.z) };
      return { key: `${to.x},${to.z}`, edit: () => moveStairs(state.house, id, to), stairs: { ...from, ...to } };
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
      // Back where it was pressed, an end that is off the grid stays off it.
      const at = isStill(event) ? { ...point, kind: 'end' } : land(event, { from: fars[0], starts: fars, raw, without: moving });
      return {
        key: `${at.x},${at.z}`,
        edit: () => editWithEnds(fars.map((far) => [far, at]), (house) =>
          moveWallEnd(house, state.floor, point, { x: at.x, z: at.z }), moving),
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
    const { stairs } = target;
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
    return { house: drag.house, part, target, stairs };
  }

  const selectTool = {
    hover: (event) => ({ cursor: pickAt(event) ? 'move' : 'default' }),

    press(event) {
      const point = pointOf(event);
      const picked = pickAt(event);
      const clicked = picked?.kind === 'room' ? picked : pickWhole(state.house, state.floor, point, toleranceOf(event));
      const toggle = state.multi || event.shiftKey;
      const group = state.selection;
      if (group?.kind === 'group' && clicked && members(group).some((p) => p.kind === clicked.kind && p.id === clicked.id)) {
        return { from: point, part: group, grip: group, clicked: toggle ? toggleMember(group, clicked) : group };
      }
      if (toggle) return { clicked: toggleMember(group, clicked) };
      if (picked?.kind === 'room') return { from: point, part: picked, grip: picked, clicked: picked };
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
      if (drag.grip.kind === 'wall' && target.ends) {
        const room = spaces(house.floors[state.floor]).find((r) => r.box && r.wallIds.includes(drag.grip.id));
        if (room) {
          const { origin, right, down } = room.box;
          preview.lengths = [[origin, right], [origin, down]].map((line, i) =>
            ({ ...lengthOf(line), label: ['Width', 'Depth'][i] }));
        } else {
          const changed = house.floors[state.floor].walls.find((wall) => {
            const old = wallsHere().find((other) => other.id === wall.id);
            return old && Math.abs(wallLength(wall) - wallLength(old)) > EPS;
          });
          preview.lengths = [lengthOf(target.ends)];
          if (changed) preview.lengths.push(lengthOf([changed.a, changed.b]));
        }
      }
      // A wall that would join another one still shows where it goes.
      if (!part && target.ends) preview.walls = [target.ends];
      return preview;
    },

    release(event) {
      if (!drag.hasMoved) return { house: state.house, selection: drag.clicked };
      if (!drag.part) return { house: state.house };
      const { house, part, stairs } = moveDragged(event);
      if (['room', 'column', 'balcony', 'group'].includes(drag.grip.kind) && house === state.house && drag.key !== '0,0') {
        onInvalid('Moving here would break a connection or lose a part. Try another spot.');
      }
      if (stairs && house === state.house && isStairSpotTaken(house, stairs)) onOverlap(stairs);
      return { house, selection: part };
    },
    showsNext: true,
  };
  function pickAt(event) {
    const point = pointOf(event);
    const part = pickPart(state.house, state.floor, point, toleranceOf(event));
    const room = spaces(state.house.floors[state.floor]).find((r) => inside(r, point));
    if (!room || pickPart(state.house, state.floor, point, 0)) return part;
    // Keep near misses on a wall easy to grab, leaving the centre of small rooms selectable.
    const gap = wallsNear(point, toleranceOf(event))[0]?.gap ?? Infinity;
    if (part && (part.kind === 'opening' || part.kind === 'stairs' || part.kind === 'column' || gap < Math.min(0.45, toleranceOf(event)))) return part;
    return { kind: 'room', id: room.id, floor: state.floor };
  }

  // What each tool does, flat and with the main button. `hover` and `move` return the preview
  // before pressing and during a drag, and `press` what the drag has to remember. `release`
  // returns the changed house, and the new selection if there is one to change.
  // With `showsNext`, letting go shows at once what the next press would do.
  // Use the same proposed house for live feedback and the eventual edit.
  function accessoryTool(kind, propose) {
    function place(event) {
      const { house, ...preview } = propose(event);
      if (house === state.house) return preview;
      const part = { kind, floor: state.floor, id: house.floors[state.floor][accessoryList[kind]].at(-1).id };
      return { ...preview, house, part };
    }
    return {
      hover: kind === 'column' ? place : (event) => ({ at: land(event) }),
      press: (event) => ({ start: land(event) }),
      move: place,
      release(event) {
        const { house } = place(event);
        if (!house) onInvalid(kind === 'column' ? 'Column limit reached.' :
          'Drag a balcony at least 1 ft each way from an upstairs outside wall. Check the balcony limit.');
        return { house: house ?? state.house };
      },
    };
  }
  function pasteAt(event) {
    const at = pointOf(event);
    const wall = wallsNear(at, toleranceOf(event))[0];
    const single = clipboard.part.kind === 'opening';
    if (single && !wall) return null;
    let part;
    const house = transform(state.house, clipboard.part, 'paste', {
      at, source: clipboard.house, floor: state.floor, wallId: single ? wall.wall.id : null,
      onPlaced: (placed) => { part = placed; },
    });
    return house === state.house ? null : { house, part, cursor: 'copy' };
  }
  const placement = {
    hover: (event) => pasteAt(event) ?? { cursor: 'not-allowed' },
    press: () => ({}),
    move: (event) => pasteAt(event) ?? { cursor: 'not-allowed' },
    release(event) {
      const result = pasteAt(event);
      if (!result) {
        onInvalid(clipboard.part.kind === 'opening' ? 'Pick a clear spot on a wall.' :
          'Paste needs clear space. Check wall joins, openings and floor limits.');
        return { house: state.house };
      }
      state.pasting = false;
      showSelection();
      return { house: result.house, selection: result.part };
    },
  };
  const tools = {
    column: accessoryTool('column', (event) => ({ house: addColumn(state.house, state.floor, pointOf(event)) })),
    balcony: accessoryTool('balcony', (event) => {
      const at = land(event);
      const lines = roomLines(drag.start, at);
      return {
        house: addBalcony(state.house, state.floor, drag.start, at), at,
        lengths: lines.slice(0, 2).map((line, i) => ({ ...lengthOf(line), label: ['Width', 'Depth'][i] })),
      };
    }),
    wall: drawingTool({ add: addWall, lines: wallLines, straightens: true }),
    room: drawingTool({
      add: addRoom, lines: roomLines, straightens: false, settle: (start, at) => snapRoom(start, at, wallsHere(), guidesHere(), thickness()),
    }),
    door: openingTool('door'),
    window: openingTool('window'),
    stairs: spotTool({
      find: (event) => stairsAt(state.house, pointOf(event), state.floor),
      show: (stairs) => stairs && { stairs },
      miss: (event) => {
        const { x, z } = pointOf(event);
        onOverlap({ x: onGrid(x), z: onGrid(z), turn: 0 });
      },
      change: (stairs) => addStairs(state.house, stairs, state.floor),
    }),
    erase: spotTool({
      find: (event) => pickWhole(state.house, state.floor, pointOf(event), toleranceOf(event)),
      show: (part) => part && { part },
      change: (part) => removePart(state.house, part),
    }),
    select: selectTool,
  };

  const active = () => state.pasting ? placement : tools[state.tool];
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
    showPreview((isHovering && active()?.hover(event)) || null);
  }

  function select(part) {
    state.selection = part;
    showSelection();
  }

  // Stops a drag without changing anything. Returns whether there was one.
  function cancel() {
    const wasDragging = drag !== null;
    drag = null;
    if (state.pasting) {
      state.pasting = false;
      showSelection();
    }
    showPreview(null);
    if (wasDragging) onDragEnd();
    return wasDragging;
  }

  return {
    setTool(name) {
      cancel();
      const changed = name !== state.tool;
      state.tool = name;
      if (changed) {
        state.multi = false;
        select(null);
      }
      if (name in tools) view.animateLift(0);
    },
    cancel,
    get isDragging() { return drag !== null; },
    clearSelection() {
      state.multi = false;
      select(null);
    },
    resetClipboard() {
      clipboard = null;
      state.canPaste = false;
    },

    // Changes the selection as one of its buttons says. Returns whether it could be used.
    act(name) {
      const part = state.selection;
      if (drag || view.lift > 0) return false;
      if (name === 'paste') {
        if (!clipboard || state.tool !== 'select') return false;
        cancel();
        state.pasting = true;
        state.multi = false;
        select(null);
        return true;
      }
      if (name === 'cancel' && state.pasting) {
        cancel();
        return true;
      }
      if (name === 'multi') {
        state.multi = !state.multi;
        showSelection();
        return true;
      }
      if (!part) return false;
      if (name === 'copy') {
        clipboard = { house: state.house, part };
        state.canPaste = true;
        showSelection();
        return true;
      }
      const batch = name === 'mirror' || (name === 'rotate' && !['opening', 'stairs'].includes(part.kind)) ||
        (name === 'delete' && ['room', 'group'].includes(part.kind));
      const next = batch ? transform(state.house, part, name) : ACTIONS[name](state.house, part);
      if (batch && next === state.house) {
        onInvalid(name === 'delete' && members(part).some((p) => p.kind === 'room')
          ? 'Nothing deleted. Shared walls are kept. Select a shared wall too to remove it.'
          : 'No change. Check the selection, wall joins and opening positions.');
      }
      commit(next);
      return true;
    },

    pointerDown(event) {
      const isTouch = event.pointerType === 'touch';
      // A hand resting on the screen doesn't disturb a pen.
      if (isTouch && held !== null) return;
      watchHeld(event);
      // A second finger means a pinch, and a pen takes over from a resting hand.
      if (drag) cancel();
      const tool = active();
      const isFirst = !isTouch || event.isPrimary;
      const isClick = isFirst && event.button === MAIN_BUTTON && view.lift > 0;
      pressedIn3D = isClick ? { x: event.clientX, y: event.clientY, pointerId: event.pointerId } : null;
      if (!tool || !isFirst || event.button !== MAIN_BUTTON || view.lift > 0) return;
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, tool, hasMoved: false, ...tool.press(event) };
      showPreview(tool.move(event), true);
    },

    pointerMove(event) {
      watchHeld(event);
      if (pressedIn3D && !isNear(event, pressedIn3D)) pressedIn3D = null;
      if (!drag) showHover(event);
      else if (event.pointerId === drag.pointerId) {
        drag.hasMoved ||= !isStill(event);
        showPreview(drag.tool.move(event), true);
      }
    },

    pointerUp(event) {
      letGo(event);
      if (event.pointerId === pressedIn3D?.pointerId && isNear(event, pressedIn3D)) onClickIn3D();
      pressedIn3D = null;
      if (event.pointerId !== drag?.pointerId) return;
      drag.hasMoved ||= !isStill(event);
      const { tool } = drag;
      const { house, selection, autoFlipped } = tool.release(event);
      drag = null;
      commit(house, autoFlipped);
      // Unless the house became another one.
      if (selection !== undefined && state.house === house) select(selection);
      resting = tool.showsNext ? null : { x: event.clientX, y: event.clientY };
      showHover(event);
      onDragEnd();
    },

    // The browser took the pointer away.
    pointerCancel(event) {
      letGo(event);
      pressedIn3D = null;
      if (event.pointerId === drag?.pointerId) cancel();
    },

    // The pointer is no longer over the canvas.
    pointerLeave(event) {
      letGo(event);
      if (!drag) showPreview(null);
    },
  };
}
