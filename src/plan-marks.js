import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { balconyEdges } from './support.js';
import { accessoryCorners, SIZES, UPHILL, doorLines, isCutout, pointOnWall, sizeOf, stairFootprint, step, unit } from './house.js';
import { stairProfile } from './stairs.js';
import { ceilingOf, wallHeights } from './heights.js';
import { cutHoles, fromRings, raise, strip, toRings } from './model/shapes.js';
import { outsideLines } from './model/garden.js';
import { fittedWalls, joinWalls, planStrips } from './model/wall-plan.js';

// What the flat drawing shows besides its walls. Marks lie on the ground and ignore depth:
// the grid is drawn first, then the guide floor with the gaps in it, then the model's walls,
// then the lines and last what someone is drawing.
export const ORDER = { grid: -2, guide: -1, gaps: -0.5, walls: 0, lines: 1, preview: 2 };
// The arrow on the stairs, in feet.
const ARROW = { length: 6, head: 0.7 };

// Shared by every set of marks. Widths are in screen pixels, so lines stay crisp at any zoom.
const inkLine = new LineMaterial({ color: 0x171717, linewidth: 1.5, depthTest: false, depthWrite: false });
const inkFill = new MeshBasicMaterial({ color: 0x171717, depthTest: false, depthWrite: false });
const bearingLine = new LineMaterial({ color: 0xe9a83b, linewidth: 2.5, depthTest: false, depthWrite: false });
const outsideLine = new LineMaterial({ color: 0x9aa79a, linewidth: 1.2, depthTest: false, depthWrite: false });
const lowFill = new MeshBasicMaterial({ color: 0xa3acb5, depthTest: false, depthWrite: false });
const deckFill = new MeshBasicMaterial({ color: 0xe6eee9, depthTest: false, depthWrite: false });
const paper = new MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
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

function buildWalls(floorData, name, material, order) {
  const strips = planStrips(floorData);
  let geometry;
  if (strips) {
    const positions = [];
    for (const [ring] of strips) {
      for (const i of [0, 2, 1, 0, 3, 2]) positions.push(ring[i][0], 0, ring[i][1]);
    }
    geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  } else geometry = raise(fromRings(joinWalls(floorData).cut), 0, 0);
  const walls = new Mesh(geometry, material);
  walls.name = name;
  walls.renderOrder = order;
  return walls;
}

// Paper in the doors and windows, so a wall of the guide floor doesn't show through them.
function buildGaps({ walls, openings, wallThickness = SIZES.wallThickness }) {
  const gaps = new Mesh(raise(fromRings(openings.map((opening) => {
    const { wallId, offset } = opening;
    const half = sizeOf(opening).width / 2;
    return strip(walls.find(({ id }) => id === wallId), offset - half, offset + half, wallThickness / 2);
  })), 0, 0), paper);
  gaps.name = 'Gaps';
  gaps.renderOrder = ORDER.gaps;
  return gaps;
}

// Walls that end below the ceiling are drawn lighter, over the dark ones.
function buildLowWalls(house, floor) {
  const data = house.floors[floor];
  const heights = wallHeights(house)[floor];
  const isLow = ({ id }) => heights.get(id) < ceilingOf(data);
  if (!data.walls.some(isLow)) return null;
  const pieces = fittedWalls(data.walls, data.wallThickness).filter((_, i) => isLow(data.walls[i]));
  const gaps = data.openings.map((opening) => {
    const { wallId, offset } = opening;
    const half = sizeOf(opening).width / 2;
    return strip(data.walls.find(({ id }) => id === wallId), offset - half, offset + half, (data.wallThickness ?? SIZES.wallThickness) / 2 + 0.01);
  });
  const low = new Mesh(raise(fromRings(pieces.flatMap((piece) => cutHoles([piece], gaps.map((gap) => [gap])))), 0, 0), lowFill);
  low.name = 'Low walls';
  low.renderOrder = ORDER.walls + 0.5;
  return low;
}

// `lines` are [from, to] pairs of plan points.
function addLines(group, name, lines, material = inkLine) {
  if (lines.length === 0) return;
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(lines.flatMap(([from, to]) => [from.x, 0, from.z, to.x, 0, to.z]));
  const marks = new LineSegments2(geometry, material);
  marks.name = name;
  marks.renderOrder = ORDER.lines;
  group.add(marks);
}

// The two faces of the wall, with the glass between them.
export function windowLines(wall, { offset, width = SIZES.window.width }, wallThickness = SIZES.wallThickness) {
  const along = unit(wall.a, wall.b);
  const middle = pointOnWall(wall, offset);
  const [half, face] = [width / 2, wallThickness / 2];
  return [-face, 0, face].map((aside) => [step(middle, along, -half, aside), step(middle, along, half, aside)]);
}

export function stairLines(stairs, hasTreads, count = stairProfile({}).count) {
  const corners = stairFootprint(stairs);
  const [a, b, c, d] = corners;
  const outline = corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]]);
  if (!hasTreads) return outline;
  const between = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
  const treads = Array.from({ length: count - 1 }, (_, i) => (i + 1) / count).map((t) => [between(a, b, t), between(d, c, t)]);
  return [...outline, ...treads];
}

// Points from the bottom step to the top one.
export function stairArrow(stairs) {
  const ahead = (distance, aside = 0) => step(stairs, UPHILL[stairs.turn], distance, aside);
  const tip = ahead(ARROW.length / 2);
  const back = ARROW.length / 2 - ARROW.head;
  return [[ahead(-ARROW.length / 2), tip], [ahead(back, -ARROW.head), tip], [ahead(back, ARROW.head), tip]];
}

// With `hasWalls` the walls are among the marks, for a house that has no 3D model yet.
export function buildPlanMarks({ house, floor, hasWalls = false }) {
  const group = new Group();
  group.name = 'Plan marks';
  group.add(buildGrid());
  if (floor > 0 && house.floors[floor - 1].walls.length > 0) {
    group.add(buildWalls(house.floors[floor - 1], 'Guide floor', guideGrey, ORDER.guide));
    if (house.floors[floor].openings.length > 0) group.add(buildGaps(house.floors[floor]));
  }

  if (hasWalls) group.add(buildWalls(house.floors[floor], 'Moved walls', inkFill, ORDER.walls));
  group.userData.hasWalls = hasWalls;
  const low = buildLowWalls(house, floor);
  if (low) group.add(low);

  const { walls, openings, columns = [], balconies = [] } = house.floors[floor];
  const fill = (items, kind, material, order) => {
    if (!items.length) return;
    const rings = items.map((item) => toRings(accessoryCorners(kind, item)));
    const mesh = new Mesh(raise(fromRings(rings), 0, 0), material);
    mesh.name = kind;
    mesh.renderOrder = order;
    group.add(mesh);
  };
  fill(house.floors[floor - 1]?.columns ?? [], 'column', guideGrey, ORDER.guide);
  fill(columns, 'column', inkFill, ORDER.walls);
  fill(balconies, 'balcony', deckFill, ORDER.gaps);
  addLines(group, 'Rails', balconies.flatMap((item) => balconyEdges(walls, item).rails));
  const bearing = walls.filter((wall) => wall.bearing).flatMap((wall) => {
    const cuts = openings.filter((o) => o.wallId === wall.id).sort((a, b) => a.offset - b.offset);
    const points = [wall.a, ...cuts.flatMap((opening) =>
      [-1, 1].map((d) => pointOnWall(wall, opening.offset + d * sizeOf(opening).width / 2))), wall.b];
    return points.flatMap((p, i) => i % 2 ? [[points[i - 1], p]] : []);
  });
  addLines(group, 'Load-bearing', bearing, bearingLine);
  const linesFor = (type, draw) => openings
    .filter((opening) => opening.type === type)
    .flatMap((opening) => draw(walls.find((wall) => wall.id === opening.wallId), opening, house.floors[floor].wallThickness));
  addLines(group, 'Door swings', linesFor('door', doorLines));
  addLines(group, 'Window lines', linesFor('window', windowLines));
  // The wall goes on below a hole that doesn't reach the floor, so its faces are drawn.
  addLines(group, 'Cutout lines', openings.filter((opening) => isCutout(opening) && opening.sill > 0).flatMap((opening) => {
    const [near, , far] = windowLines(walls.find(({ id }) => id === opening.wallId), opening, house.floors[floor].wallThickness);
    return [near, far];
  }));
  if (floor === 0) addLines(group, 'Outside lines', outsideLines(house), outsideLine);
  const { count } = stairProfile(house.floors[floor]);
  const flights = house.stairs.filter((s) => s.floor === floor || s.floor + 1 === floor);
  addLines(group, 'Stairs', flights.flatMap((s) => stairLines(s, s.floor === floor, count)));
  addLines(group, 'Stair arrows', flights.filter((s) => s.floor === floor).flatMap(stairArrow));
  return group;
}

// Materials are shared, so only the shapes are freed.
export function disposePlanMarks(group) {
  group.traverse((object) => object.geometry?.dispose());
}
