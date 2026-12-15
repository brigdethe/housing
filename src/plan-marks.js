import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { SIZES, pointOnWall } from './house.js';
import { STEPS, stairFootprint } from './model/building.js';
import { fromRings, raise, step, unit } from './model/shapes.js';
import { joinWalls } from './model/wall-plan.js';

// What the flat drawing shows besides its walls. Marks lie on the ground and ignore depth:
// the grid is drawn first, then the guide floor, then the model's walls, then the lines.
const ORDER = { grid: -2, guide: -1, lines: 1 };
const ARC_STEPS = 24;

// Shared by every set of marks. Widths are in screen pixels, so lines stay crisp at any zoom.
const inkLine = new LineMaterial({ color: 0x171717, linewidth: 1.5, depthTest: false, depthWrite: false });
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
