import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { SIZES, wallLength } from './house.js';
import { ORDER } from './plan-marks.js';

const selected = new MeshBasicMaterial({ color: 0xb3d6f2, depthTest: false, depthWrite: false });

// The most walls and lengths one drag shows.
const PREVIEW_WALLS = 4;
const PREVIEW_LENGTHS = 2;
// Pixels between a wall and its length, and between a length and the edge of the canvas.
const LABEL_GAP = 8;
const LABEL_EDGE = 8;

// The middle of the part of a line inside a width by height rectangle, or of the whole line
// when none of it is.
function visibleMiddle(from, to, { width, height }) {
  let [start, end] = [0, 1];
  for (const [at, change, size] of [[from.x, to.x - from.x, width], [from.y, to.y - from.y, height]]) {
    if (change === 0) continue;
    const [p, q] = [-at / change, (size - at) / change];
    start = Math.max(start, Math.min(p, q));
    end = Math.min(end, Math.max(p, q));
  }
  const middle = start < end ? (start + end) / 2 : 0.5;
  return { x: from.x + (to.x - from.x) * middle, y: from.y + (to.y - from.y) * middle };
}

// The middle of a label beside a line on the canvas: above it, or to the right of an upright
// one, and never past the canvas's edge. `half` is half the wall's thickness in pixels.
export function labelPlace(from, to, half, label, canvas) {
  const middle = visibleMiddle(from, to, canvas);
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  let [x, y] = [(to.y - from.y) / length, (from.x - to.x) / length];
  if (y > 1e-6 || (Math.abs(y) <= 1e-6 && x < 0)) [x, y] = [-x, -y];
  const away = half + LABEL_GAP + (Math.abs(x) * label.width + Math.abs(y) * label.height) / 2;
  const inside = (value, size, room) => Math.max(size / 2 + LABEL_EDGE, Math.min(room - size / 2 - LABEL_EDGE, value));
  return {
    x: inside(middle.x + x * away, label.width, canvas.width),
    y: inside(middle.y + y * away, label.height, canvas.height),
  };
}

// Shows what someone is drawing: walls in the plan, with lengths and the point where the
// pointer lands in `overlay`, which covers the canvas. Moving it only moves these few parts.
export function createPreview(overlay, view) {
  const group = new Group();
  group.name = 'Preview';
  const shape = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const walls = Array.from({ length: PREVIEW_WALLS }, () => {
    const wall = new Mesh(shape, selected);
    wall.renderOrder = ORDER.preview;
    // Drawn from the start, with no size, so the first drag doesn't wait for the graphics card.
    wall.scale.set(0, 1, 0);
    wall.frustumCulled = false;
    group.add(wall);
    return wall;
  });
  const addMark = (className) => {
    const mark = document.createElement('div');
    mark.className = className;
    mark.hidden = true;
    overlay.append(mark);
    return mark;
  };
  const landing = addMark('landing');
  const labels = Array.from({ length: PREVIEW_LENGTHS }, () => addMark('length'));
  // Otherwise the first length would show in another font.
  document.fonts.load('13px "IBM Plex Mono"').catch(() => {});
  view.setPreview(group);

  let shown = null;

  const move = (mark, { x, y }) => { mark.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; };

  return {
    // `preview` comes from the tools, or is null for nothing.
    show(preview) {
      if (!preview && !shown) return;
      shown = preview;
      walls.forEach((wall, i) => {
        const line = preview?.walls?.[i];
        wall.visible = Boolean(line);
        if (!line) return;
        const [a, b] = line;
        // Like real walls, it runs on by half its thickness at both ends.
        wall.scale.set(wallLength({ a, b }) + SIZES.wallThickness, 1, SIZES.wallThickness);
        wall.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        wall.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      });
      landing.hidden = !preview?.at;
      landing.classList.toggle('is-joined', Boolean(preview?.at) && preview.at.kind !== 'grid');
      labels.forEach((label, i) => {
        const length = preview?.lengths?.[i];
        label.hidden = !length;
        if (length && label.textContent !== length.text) label.textContent = length.text;
      });
      view.render();
    },

    // Keeps the marks in place. Runs after each redraw, so they follow panning and zooming.
    place() {
      if (!shown) return;
      const { left, top, width, height } = view.canvas.getBoundingClientRect();
      const onCanvas = (point) => {
        const { x, y } = view.planToScreen(point);
        return { x: x - left, y: y - top };
      };
      const half = (SIZES.wallThickness / 2) * view.pixelsPerFoot;
      const sizes = labels.map(({ offsetWidth, offsetHeight }) => ({ width: offsetWidth, height: offsetHeight }));
      if (shown.at) move(landing, onCanvas(shown.at));
      shown.lengths?.forEach(({ from, to }, i) =>
        move(labels[i], labelPlace(onCanvas(from), onCanvas(to), half, sizes[i], { width, height })));
    },
  };
}
