import { addRoom, addWall, roomLines, wallLines } from './edits.js';
import { LIMITS, wallLength } from './house.js';
import { snapPoint } from './snap.js';

// Turns pointer actions on the canvas into edits. Nothing changes until a drag ends: on the
// way, `showPreview` gets what to draw, or null for nothing:
//   at       where the pointer lands, with the kind of thing it snapped to
//   walls    [a, b] lines that would be drawn
//   lengths  the lines that show their length, as { from, to, text }

// How close things snap, in screen pixels. Fingers are less exact.
const SNAP = { touch: 18, other: 10 };
// Moving less than this is a click.
const STILL = { touch: 8, other: 4 };
const MAIN_BUTTON = 0;

// Tools that drag from one point to another. `lines` gives the walls `add` would draw, the
// first ones being those that show a length. Walls straighten themselves as they go.
const DRAG_TOOLS = {
  wall: { add: addWall, lines: wallLines, straightens: true },
  room: { add: addRoom, lines: roomLines, straightens: false },
};
const LENGTHS_SHOWN = 2;

export function formatFeet(feet) {
  const inches = Math.round(feet * 12);
  return `${Math.floor(inches / 12)}' ${inches % 12}"`;
}

const limited = (value) => Math.min(LIMITS.reach, Math.max(-LIMITS.reach, value));
const reachOf = (sizes, { pointerType }) => sizes[pointerType] ?? sizes.other;

export function createTools({ view, state, commit, showPreview }) {
  // The pointer that is dragging, where it was pressed and the plan point it started from.
  let drag = null;

  // Where an event lands on the plan.
  function land(event, from = null) {
    const raw = view.screenToPlan(event.clientX, event.clientY);
    // Floor 2 also snaps to Floor 1, which shows underneath.
    const walls = state.house.floors.slice(0, state.floor + 1).flatMap((floor) => floor.walls);
    const tolerance = reachOf(SNAP, event) / view.pixelsPerFoot;
    return snapPoint({ x: limited(raw.x), z: limited(raw.z) }, walls, { tolerance, from });
  }

  // Where the drag would end now. Close to where it was pressed, that is where it started,
  // so a click can't join two things that are near each other.
  function landDrag(event) {
    const moved = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
    if (moved < reachOf(STILL, event)) return drag.start;
    return land(event, drag.tool.straightens ? drag.start : null);
  }

  function showDrag(event) {
    const at = landDrag(event);
    const walls = drag.tool.lines(drag.start, at);
    const lengths = walls.slice(0, LENGTHS_SHOWN)
      .map(([from, to]) => ({ from, to, text: formatFeet(wallLength({ a: from, b: to })) }));
    showPreview({ at, walls, lengths });
  }

  // Before pressing, a mouse or a pen shows where it will land.
  function showLanding(event) {
    const canDraw = state.tool in DRAG_TOOLS && view.lift === 0;
    const isHovering = event.pointerType !== 'touch' && event.buttons === 0;
    showPreview(canDraw && isHovering ? { at: land(event), walls: [], lengths: [] } : null);
  }

  // Stops a drag without drawing anything. Returns whether there was one.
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
      if (name in DRAG_TOOLS) view.animateLift(0);
    },
    cancel,

    pointerDown(event) {
      const isTouch = event.pointerType === 'touch';
      // A hand resting on the screen doesn't disturb a pen.
      if (drag && isTouch && !drag.isTouch) return;
      // A second finger means a pinch, and a pen takes over from a resting hand.
      if (drag) cancel();
      const isFirst = !isTouch || event.isPrimary;
      if (!isFirst || event.button !== MAIN_BUTTON || view.lift > 0 || !(state.tool in DRAG_TOOLS)) return;
      drag = {
        pointerId: event.pointerId, isTouch, x: event.clientX, y: event.clientY,
        tool: DRAG_TOOLS[state.tool], start: land(event),
      };
      showDrag(event);
    },

    pointerMove(event) {
      if (!drag) showLanding(event);
      else if (event.pointerId === drag.pointerId) showDrag(event);
    },

    pointerUp(event) {
      if (event.pointerId !== drag?.pointerId) return;
      const [{ tool, start }, end] = [drag, landDrag(event)];
      drag = null;
      commit(tool.add(state.house, state.floor, start, end));
      showLanding(event);
    },

    // The browser took the pointer away.
    pointerCancel(event) {
      if (event.pointerId === drag?.pointerId) cancel();
    },

    // The pointer is no longer over the canvas.
    pointerLeave() {
      if (!drag) showPreview(null);
    },
  };
}
