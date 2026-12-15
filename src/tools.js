import { addRoom, addWall, roomLines, wallLines } from './edits.js';
import { LIMITS, wallLength } from './house.js';
import { snapPoint } from './snap.js';

// Turns pointer actions on the canvas into edits. Nothing changes until a drag ends: on the
// way, `showPreview` gets what to draw, or null for nothing. Every part of it is optional:
//   at       where the pointer lands, with the kind of thing it snapped to
//   walls    [a, b] lines that would be drawn
//   lengths  the lines that show their length, as { from, to, text }

// How close things snap, in screen pixels. Fingers are less exact.
const SNAP = { touch: 18, other: 10 };
// Moving less than this is a click.
const STILL = { touch: 8, other: 4 };
const MAIN_BUTTON = 0;

const LENGTHS_SHOWN = 2;

export function formatFeet(feet) {
  const inches = Math.round(feet * 12);
  return `${Math.floor(inches / 12)}' ${inches % 12}"`;
}

const limited = (value) => Math.min(LIMITS.reach, Math.max(-LIMITS.reach, value));
const reachOf = (sizes, { pointerType }) => sizes[pointerType] ?? sizes.other;

const lengthOf = ([from, to]) => ({ from, to, text: formatFeet(wallLength({ a: from, b: to })) });

export function createTools({ view, state, commit, showPreview }) {
  // The pointer that is dragging, where it was pressed, its tool and what that tool remembers.
  let drag = null;
  // The pen or mouse that is pressed, even after its drag was cancelled.
  let held = null;

  // Where an event lands on the plan.
  function land(event, from = null) {
    const raw = view.screenToPlan(event.clientX, event.clientY);
    // Floor 2 also snaps to Floor 1, which shows underneath.
    const walls = state.house.floors.slice(0, state.floor + 1).flatMap((floor) => floor.walls);
    const tolerance = reachOf(SNAP, event) / view.pixelsPerFoot;
    return snapPoint({ x: limited(raw.x), z: limited(raw.z) }, walls, { tolerance, from });
  }

  // Draws from one point to another. `lines` gives the walls `add` would draw, the first
  // ones being those that show a length.
  function drawingTool({ add, lines, straightens }) {
    // Close to where it was pressed, a drag ends where it started, so a click can't join two
    // things that are near each other.
    const endOf = (event) => (isStill(event) ? drag.start : land(event, straightens ? drag.start : null));
    return {
      hover: (event) => ({ at: land(event), walls: [], lengths: [] }),
      press: (event) => ({ start: land(event) }),
      move(event) {
        const at = endOf(event);
        const walls = lines(drag.start, at);
        return { at, walls, lengths: walls.slice(0, LENGTHS_SHOWN).map(lengthOf) };
      },
      release: (event) => add(state.house, state.floor, drag.start, endOf(event)),
    };
  }

  // What each tool does, flat and with the main button. `hover` and `move` return the preview
  // before pressing and during a drag, `press` what the drag has to remember, and `release`
  // the changed house.
  const tools = {
    wall: drawingTool({ add: addWall, lines: wallLines, straightens: true }),
    room: drawingTool({ add: addRoom, lines: roomLines, straightens: false }),
  };

  const isStill = (event) => Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < reachOf(STILL, event);

  function watchHeld({ pointerType, pointerId, buttons }) {
    if (pointerType !== 'touch') held = buttons === 0 ? null : pointerId;
  }
  function letGo({ pointerId }) {
    if (pointerId === held) held = null;
  }

  // Before pressing, a mouse or a pen shows what it would do.
  function showHover(event) {
    const isHovering = event.pointerType !== 'touch' && event.buttons === 0 && view.lift === 0;
    showPreview((isHovering && tools[state.tool]?.hover(event)) || null);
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
      state.tool = name;
      if (name in tools) view.animateLift(0);
    },
    cancel,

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
      drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, tool, ...tool.press(event) };
      showPreview(tool.move(event));
    },

    pointerMove(event) {
      watchHeld(event);
      if (!drag) showHover(event);
      else if (event.pointerId === drag.pointerId) showPreview(drag.tool.move(event));
    },

    pointerUp(event) {
      letGo(event);
      if (event.pointerId !== drag?.pointerId) return;
      const house = drag.tool.release(event);
      drag = null;
      commit(house);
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
