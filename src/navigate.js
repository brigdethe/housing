// Turning, panning and zooming with a mouse, a trackpad or fingers.
// Flat, a left drag or a single finger does nothing here: it belongs to the drawing tools.

const ZOOM_PER_PIXEL = 0.0015;
// Trackpad pinches arrive as small wheel movements with Ctrl held, except in Safari.
const PINCH_PER_PIXEL = 0.01;
// One notch of any wheel zooms by at most this.
const LARGEST_STEP = 0.25;
const LINE = 16;
const PAGE = 400;

const RIGHT_BUTTON = 2;

const middleOf = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const apart = ([a, b]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));

export function addNavigation(view) {
  const { canvas } = view;
  const pointers = new Map();
  let isTouching = false;
  // 'turn', 'pan' or 'pinch' while something is being dragged.
  let action = null;

  const begin = (next) => {
    action = next;
    canvas.classList.toggle('is-dragging', action !== null);
  };

  // The browser adds nothing of its own to touches here. Chrome would otherwise ignore a tap,
  // on anything, that comes right after a quick drag on the canvas.
  canvas.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });

  canvas.addEventListener('pointerdown', (event) => {
    const isTouch = event.pointerType === 'touch';
    // A hand often rests on the screen while a pen is used. Touches never interrupt a pen or
    // a mouse, and a pen or a mouse takes over from touches.
    if (pointers.size > 0 && !isTouching) return;
    if (![0, RIGHT_BUTTON].includes(event.button)) return;
    // Whoever presses while the house comes down wants to draw. This listener runs before the
    // tools', so they find the drawing flat.
    if (view.isLowering && event.button === 0) view.setLift(0);
    if (!isTouch) pointers.clear();
    // A third finger changes nothing.
    if (pointers.size === 2) return;
    if (pointers.size === 1) begin('pinch');
    else if (event.button === RIGHT_BUTTON) begin('pan');
    else begin(view.lift > 0 ? 'turn' : null);
    isTouching = isTouch;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const before = [...pointers.values()];
    const next = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, next);
    if (action === 'turn') view.turnBy(next.x - last.x, next.y - last.y);
    if (action === 'pan') view.panBy(next.x - last.x, next.y - last.y);
    if (action === 'pinch' && pointers.size === 2) {
      const after = [...pointers.values()];
      const [from, to] = [middleOf(before), middleOf(after)];
      view.panBy(to.x - from.x, to.y - from.y);
      view.zoomAt(apart(after) / apart(before), to.x, to.y);
    }
  });

  // Also runs when a drag is cancelled. The finger left after a pinch does nothing until
  // it is lifted, so the house doesn't jump.
  canvas.addEventListener('lostpointercapture', (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) begin(null);
  });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const pixels = event.deltaY * [1, LINE, PAGE][event.deltaMode];
    const amount = pixels * (event.ctrlKey ? PINCH_PER_PIXEL : ZOOM_PER_PIXEL);
    const step = Math.min(LARGEST_STEP, Math.max(-LARGEST_STEP, amount));
    view.zoomAt(Math.exp(-step), event.clientX, event.clientY);
  }, { passive: false });

  // Safari on a Mac reports trackpad pinches as gestures, whose scale counts from the start.
  // On an iPad they come as well as the touches, which already zoom.
  let lastScale = 1;
  canvas.addEventListener('gesturestart', (event) => {
    event.preventDefault();
    lastScale = event.scale;
  });
  canvas.addEventListener('gesturechange', (event) => {
    event.preventDefault();
    if (pointers.size === 0) view.zoomAt(event.scale / lastScale, event.clientX, event.clientY);
    lastScale = event.scale;
  });

  // It would open at the end of a right drag.
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
}
