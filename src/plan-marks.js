import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { SIZES, pointOnWall, wallLength } from './house.js';
import { STEPS, stairFootprint } from './model/building.js';
import { fromRings, raise, step, unit } from './model/shapes.js';
import { joinWalls } from './model/wall-plan.js';

// What the flat drawing shows besides its walls. Marks lie on the ground and ignore depth:
// the grid is drawn first, then the guide floor, then the model's walls, then the lines and
// last what someone is drawing.
const ORDER = { grid: -2, guide: -1, lines: 1, preview: 2 };
const ARC_STEPS = 24;

// Shared by every set of marks. Widths are in screen pixels, so lines stay crisp at any zoom.
const inkLine = new LineMaterial({ color: 0x171717, linewidth: 1.5, depthTest: false, depthWrite: false });
const selected = new MeshBasicMaterial({ color: 0xb3d6f2, depthTest: false, depthWrite: false });
const guideGrey = new MeshBasicMaterial({ color: 0xd9dcdf, depthTest: false, depthWrite: false });

// Dots are worked out for each pixel. Every second dot fades away as the drawing gets
// smaller, so the paper never looks crowded and the spacing never jumps.
const DOT_GAP = 14;
const GRID_SIZE = 4000;
const gridPaper = new ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: { spacing: { value: 1 }, blend: { value: 1 }, scale: { value: 1 }, pixelRatio: { value: 1 } },
  vertexShader: `
    varying vec2 plan;
    void main() {
      plan = (modelMatrix * vec4(position, 1.0)).xz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform float spacing, blend, scale, pixelRatio;
    varying vec2 plan;
    float dots(float gap) {
      vec2 away = (abs(fract(plan / gap + 0.5) - 0.5)) * gap * scale;
      return clamp((1.1 - length(away)) * pixelRatio + 0.5, 0.0, 1.0);
    }
    void main() {
      float dot = max(dots(spacing * 2.0), dots(spacing) * blend);
      gl_FragColor = vec4(mix(vec3(1.0), vec3(0.68, 0.70, 0.72), dot), 1.0);
    }`,
});

const canvasSize = new Vector2();

function buildGrid() {
  const grid = new Mesh(new PlaneGeometry(GRID_SIZE, GRID_SIZE).rotateX(-Math.PI / 2), gridPaper);
  grid.name = 'Grid';
  grid.renderOrder = ORDER.grid;
  grid.onBeforeRender = (renderer, scene, camera) => {
    const { spacing, blend, scale, pixelRatio } = gridPaper.uniforms;
    scale.value = renderer.getSize(canvasSize).x / (camera.right - camera.left);
    const doublings = Math.max(0, Math.ceil(Math.log2(DOT_GAP / (SIZES.grid * scale.value))));
    spacing.value = SIZES.grid * 2 ** doublings;
    blend.value = Math.min(1, (spacing.value * scale.value) / DOT_GAP - 1);
    pixelRatio.value = renderer.getPixelRatio();
  };
  return grid;
}

function buildGuide(floorData) {
  const guide = new Mesh(raise(fromRings(joinWalls(floorData).cut), 0, 0), guideGrey);
  guide.name = 'Guide floor';
  guide.renderOrder = ORDER.guide;
  return guide;
}

// `lines` are [from, to] pairs of plan points.
function addLines(group, name, lines) {
  if (lines.length === 0) return;
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(lines.flatMap(([from, to]) => [from.x, 0, from.z, to.x, 0, to.z]));
  const marks = new LineSegments2(geometry, inkLine);
  marks.name = name;
  marks.renderOrder = ORDER.lines;
  group.add(marks);
}

// Where a door turns, where it closes, and where its edge is when it stands open. It matches
// the 3D door: the hinge is nearer the wall's start and the door opens towards (-dz, dx),
// or the other end and the other side when flipped.
export function doorSwing(wall, { offset, flip }) {
  const along = unit(wall.a, wall.b);
  const { width } = SIZES.door;
  const way = flip ? -1 : 1;
  const hinge = pointOnWall(wall, offset - (way * width) / 2);
  return { hinge, latch: pointOnWall(wall, offset + (way * width) / 2), open: step(hinge, along, 0, way * width) };
}

function swingLines(wall, door) {
  const { hinge, latch, open } = doorSwing(wall, door);
  const at = (turn) => {
    const [toOpen, toLatch] = [Math.cos(turn), Math.sin(turn)];
    return {
      x: hinge.x + (open.x - hinge.x) * toOpen + (latch.x - hinge.x) * toLatch,
      z: hinge.z + (open.z - hinge.z) * toOpen + (latch.z - hinge.z) * toLatch,
    };
  };
  const arc = Array.from({ length: ARC_STEPS + 1 }, (_, i) => at((i * Math.PI) / 2 / ARC_STEPS));
  return [[hinge, open], ...arc.slice(1).map((point, i) => [arc[i], point])];
}

// The two faces of the wall, with the glass between them.
function windowLines(wall, { offset }) {
  const along = unit(wall.a, wall.b);
  const middle = pointOnWall(wall, offset);
  const [half, face] = [SIZES.window.width / 2, SIZES.wallThickness / 2];
  return [-face, 0, face].map((aside) => [step(middle, along, -half, aside), step(middle, along, half, aside)]);
}

function stairLines(stairs, hasTreads) {
  const corners = stairFootprint(stairs);
  const [a, b, c, d] = corners;
  const outline = corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]]);
  if (!hasTreads) return outline;
  const between = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
  const treads = Array.from({ length: STEPS - 1 }, (_, i) => (i + 1) / STEPS).map((t) => [between(a, b, t), between(d, c, t)]);
  return [...outline, ...treads];
}

export function buildPlanMarks({ house, floor }) {
  const group = new Group();
  group.name = 'Plan marks';
  group.add(buildGrid());
  if (floor === 1 && house.floors[0].walls.length > 0) group.add(buildGuide(house.floors[0]));

  const { walls, openings } = house.floors[floor];
  const linesFor = (type, draw) => openings
    .filter((opening) => opening.type === type)
    .flatMap((opening) => draw(walls.find((wall) => wall.id === opening.wallId), opening));
  addLines(group, 'Door swings', linesFor('door', swingLines));
  addLines(group, 'Window lines', linesFor('window', windowLines));
  addLines(group, 'Stairs', house.stairs.flatMap((stairs) => stairLines(stairs, floor === 0)));
  return group;
}

// Materials are shared, so only the shapes are freed.
export function disposePlanMarks(group) {
  group.traverse((object) => object.geometry?.dispose());
}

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
        const line = preview?.walls[i];
        wall.visible = Boolean(line);
        if (!line) return;
        const [a, b] = line;
        // Like real walls, it runs on by half its thickness at both ends.
        wall.scale.set(wallLength({ a, b }) + SIZES.wallThickness, 1, SIZES.wallThickness);
        wall.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        wall.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      });
      landing.hidden = !preview;
      landing.classList.toggle('is-joined', Boolean(preview) && preview.at.kind !== 'grid');
      labels.forEach((label, i) => {
        const length = preview?.lengths[i];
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
      move(landing, onCanvas(shown.at));
      shown.lengths.forEach(({ from, to }, i) =>
        move(labels[i], labelPlace(onCanvas(from), onCanvas(to), half, sizes[i], { width, height })));
    },
  };
}
