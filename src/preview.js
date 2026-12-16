import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { contents } from './transforms.js';
import { spaceById } from './spaces.js';
import { stairProfile } from './stairs.js';
import { accessoryList, accessoryCorners, SIZES, doorLines, doorSwing, isCutout, pointOnWall, sizeOf, stairFootprint, step, unit, wallLength } from './house.js';
import { fromRings, raise, strip, toRings } from './model/shapes.js';
import { ORDER, stairArrow, stairLines, windowLines } from './plan-marks.js';

const selected = new MeshBasicMaterial({ color: 0x90c9ff, depthTest: false, depthWrite: false });
// Heavier than the drawing's own lines, so a marked part doesn't stand out by its colour alone.
const markLine = new LineMaterial({ color: 0x171717, linewidth: 2.5, depthTest: false, depthWrite: false });
// For lines so close together that heavier ones would hide the blue on a small screen.
const thinLine = new LineMaterial({ color: 0x171717, linewidth: 1, depthTest: false, depthWrite: false });


// The most walls and lengths one drag shows: a room and loose ends that join it.
const PREVIEW_WALLS = 8;
const PREVIEW_LENGTHS = 2;
// Pixels between a wall and its length, between a selected part and its buttons, and between
// either of those and the edge of the canvas.
const LABEL_GAP = 8;
const BAR_GAP = 14;
const EDGE = 8;

// The part of a line inside a width by height rectangle, as the share of it at which that
// starts and ends. Null when none of it is.
function visiblePart(from, to, { width, height }) {
  let [start, end] = [0, 1];
  for (const [at, change, size] of [[from.x, to.x - from.x, width], [from.y, to.y - from.y, height]]) {
    if (change === 0) continue;
    const [p, q] = [-at / change, (size - at) / change];
    start = Math.max(start, Math.min(p, q));
    end = Math.min(end, Math.max(p, q));
  }
  return start < end ? [start, end] : null;
}

// The direction square to a line that points up, or right when the line is upright.
function upwards({ x, y }) {
  const isDown = -x > 1e-6 || (Math.abs(x) <= 1e-6 && y < 0);
  return isDown ? { x: -y + 0, y: x } : { x: y, y: -x };
}

// Keeps the middle of something `size` long on a canvas with this much `room`.
const within = (value, size, room) => Math.max(size / 2 + EDGE, Math.min(room - size / 2 - EDGE, value));

// The middle of a label beside a line on the canvas: above it, or to the right of an upright
// one, and never past the canvas's edge. `half` is half the wall's thickness in pixels.
export function labelPlace(from, to, half, label, canvas) {
  const [start, end] = visiblePart(from, to, canvas) ?? [0, 1];
  const at = (start + end) / 2;
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const { x, y } = upwards({ x: (to.x - from.x) / length, y: (to.y - from.y) / length });
  const away = half + LABEL_GAP + (Math.abs(x) * label.width + Math.abs(y) * label.height) / 2;
  return {
    x: within(from.x + (to.x - from.x) * at + x * away, label.width, canvas.width),
    y: within(from.y + (to.y - from.y) * at + y * away, label.height, canvas.height),
  };
}

// What to mark for a part of a house: shapes of one `type`, with the middle and the angle of
// each on the plan. A wall comes in the pieces between its openings, and they are marked too,
// because they go wherever it goes.
export function partShapes(house, { kind, id, floor, parts }) {
  if (kind === 'group' || kind === 'room') {
    return contents(house, { kind, id, floor, parts }).marks.flatMap((part) => partShapes(house, part));
  }
  const HALF_WALL = (house.floors[floor].wallThickness ?? SIZES.wallThickness) / 2;
  const find = (parts) => parts.filter((part) => part.id === id);
  if (accessoryList[kind]) {
    const box = stripOf(house, { kind, id, floor });
    if (!box) return [];
    const { from, to, half } = box;
    return [{ type: 'wall', x: (from.x + to.x) / 2, z: from.z, angle: 0, length: to.x - from.x, depth: 2 * half }];
  }
  if (kind === 'stairs') return find(house.stairs).map(stairShape);
  const { walls, openings } = house.floors[floor];
  if (kind === 'opening') {
    return find(openings).map((opening) => openingShape({ ...opening, wall: walls.find((wall) => wall.id === opening.wallId) }, 4 * HALF_WALL));
  }
  return find(walls).flatMap((wall) => {
    const onIt = openings.filter((opening) => opening.wallId === id).sort((p, q) => p.offset - q.offset);
    const edges = onIt.flatMap((opening) => [-1, 1].map((side) => opening.offset + (side * sizeOf(opening).width) / 2));
    const stops = [-HALF_WALL, ...edges, wallLength(wall) + HALF_WALL];
    const pieces = [];
    for (let i = 0; i < stops.length; i += 2) {
      const [start, end] = [stops[i], stops[i + 1]];
      pieces.push({ type: 'wall', ...placeOnWall(wall, (start + end) / 2), length: end - start });
    }
    return [...pieces.filter(({ length }) => length > 1e-6), ...onIt.map((opening) => openingShape({ ...opening, wall }, 4 * HALF_WALL))];
  });
}

const placeOnWall = (wall, offset) => ({
  ...pointOnWall(wall, offset), angle: Math.atan2(wall.b.z - wall.a.z, wall.b.x - wall.a.x),
});
// A flipped door hinges at the other end and opens to the other side, which is half a turn.
function openingShape(opening, depth) {
  const { type, wall, offset, flip, mirrored } = opening;
  const { x, z, angle } = placeOnWall(wall, offset);
  // Holes come in any width, like walls.
  if (isCutout(opening)) return { type: 'wall', x, z, angle, length: opening.width, depth };
  return { type, x, z, angle: angle + (flip ? Math.PI : 0), ...(mirrored && { mirrored }) };
}
const stairShape = ({ x, z, turn }) => ({ type: 'stairs', x, z, angle: (turn * Math.PI) / 2 });

// The space a part takes on the plan, as a thick line from one point to another. Null when
// the part is gone.
export function stripOf(house, { kind, id, floor, parts }) {
  if (kind === 'group') return stripOf(house, parts[0]);
  const HALF_WALL = (house.floors[floor].wallThickness ?? SIZES.wallThickness) / 2;
  if (kind === 'room') {
    const [from, to] = spaceById(house.floors[floor], id).points;
    return { from, to, half: HALF_WALL };
  }
  const find = (parts) => parts.find((part) => part.id === id);
  if (accessoryList[kind]) {
    const item = find(house.floors[floor][accessoryList[kind]] ?? []);
    if (!item) return null;
    const [a, , b] = accessoryCorners(kind, item);
    const z = (a.z + b.z) / 2;
    return { from: { x: a.x, z }, to: { x: b.x, z }, half: (b.z - a.z) / 2 };
  }
  if (kind === 'stairs') {
    const stairs = find(house.stairs);
    if (!stairs) return null;
    const [a, b, c, d] = stairFootprint(stairs);
    const between = (p, q) => ({ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 });
    return { from: between(a, d), to: between(b, c), half: SIZES.stairs.width / 2 };
  }
  const { walls, openings } = house.floors[floor];
  const opening = kind === 'opening' ? find(openings) : null;
  const wall = kind === 'opening' ? walls.find((other) => other.id === opening?.wallId) : find(walls);
  if (!wall) return null;
  const along = unit(wall.a, wall.b);
  if (!opening) return { from: step(wall.a, along, -HALF_WALL, 0), to: step(wall.b, along, HALF_WALL, 0), half: HALF_WALL };
  const reach = sizeOf(opening).width / 2;
  const [from, to] = [-reach, reach].map((ahead) => pointOnWall(wall, opening.offset + ahead));
  if (opening.type !== 'door') return { from, to, half: 2 * HALF_WALL };
  // From the wall's far face to the edge of the open door.
  const { hinge, open } = doorSwing(wall, opening);
  const swing = unit(hinge, open);
  const aside = (reach * 2 - HALF_WALL) / 2;
  return { from: step(from, swing, aside, 0), to: step(to, swing, aside, 0), half: reach + HALF_WALL / 2 };
}

const boxCorners = ({ x, y }, { width, height }) =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: x + (i * width) / 2, y: y + (j * height) / 2 }));

// Whether two convex shapes on the canvas overlap, given the directions their sides face.
function overlaps(corners, others, directions) {
  return directions.every(({ x, y }) => {
    const [p, q] = [corners, others].map((points) => points.map((point) => point.x * x + point.y * y));
    return Math.min(...p) < Math.max(...q) && Math.min(...q) < Math.max(...p);
  });
}

// The middle of the buttons for a selected part, which is a thick line on the canvas. They
// go beside the part, above it if they can, where they cover neither it nor `controls`, a
// list of boxes given by their middle and size. They never leave the canvas.
export function barPlace({ from, to, half }, size, canvas, controls) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const up = upwards(along);
  const square = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  const part = [[from, -half], [to, -half], [to, half], [from, half]].map(([p, aside]) => ({ x: p.x + up.x * aside, y: p.y + up.y * aside }));
  const inside = ({ x, y }) => ({
    x: within(x, size.width, canvas.width), y: within(y, size.height, canvas.height),
  });
  // Far enough from an edge facing `way` for the buttons to clear it.
  const clear = ({ x, y }) => BAR_GAP + (Math.abs(x) * size.width + Math.abs(y) * size.height) / 2;
  const beside = (p, way, distance) => inside({ x: p.x + way.x * distance, y: p.y + way.y * distance });

  const [first, last] = visiblePart(from, to, canvas) ?? [0, 1];
  const places = [0.5, 0.25, 0.75, 0, 1].flatMap((t) => {
    const at = first + (last - first) * t;
    const p = { x: from.x + (to.x - from.x) * at, y: from.y + (to.y - from.y) * at };
    return [1, -1].map((side) => beside(p, { x: up.x * side, y: up.y * side }, half + clear(up)));
  });
  places.push(beside(to, along, clear(along)), beside(from, { x: -along.x, y: -along.y }, clear(along)));
  // For a part that is behind a control.
  places.push(...controls.map((box) => inside({ x: from.x, y: box.y - (box.height + size.height) / 2 - BAR_GAP })));

  // Wide action bars can span both the lift slider and the zoom controls
  // in landscape. Leave an escape route to a free corner.
  for (const x of [canvas.width / 2, 0, canvas.width]) {
    for (const y of [0, canvas.height]) places.push(inside({ x, y }));
  }
  for (const box of controls) {
    places.push(inside({ x: box.x + (box.width + size.width) / 2 + EDGE, y: 0 }));
    places.push(inside({ x: box.x - (box.width + size.width) / 2 - EDGE, y: 0 }));
  }
  // On short phones, only the strip between the edit row and the slider may fit.
  for (const box of controls) {
    for (const side of [-1, 1]) {
      const y = box.y + side * ((box.height + size.height) / 2 + EDGE);
      for (const x of [canvas.width / 2, 0, canvas.width]) places.push(inside({ x, y }));
    }
  }
  const isFree = (place) => !overlaps(boxCorners(place, size), part, [...square, along, up]);
  const free = places.filter(isFree);
  const isClear = (place) => !controls.some((box) => overlaps(boxCorners(place, size), boxCorners(box, box), square));
  return free.find(isClear) ?? places.find(isClear) ?? free[0] ?? places[0];
}

// The shapes a part can be marked with, around the origin and along x. Placing and turning
// them is all it takes to show a part anywhere, so a drag prepares nothing for the graphics card.
function buildTemplates(wallThickness, count) {
  const HALF_WALL = wallThickness / 2;
  const fill = (...areas) => raise(fromRings(areas), 0, 0);
  const lines = (pairs) => {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(pairs.flatMap(([from, to]) => [from.x, 0, from.z, to.x, 0, to.z]));
    return geometry;
  };
  const wallOf = (length) => ({ a: { x: -length / 2, z: 0 }, b: { x: length / 2, z: 0 } });
  const outline = (length, depth) => {
    const [x, z] = [length / 2, depth / 2];
    const corners = [{ x: -x, z: -z }, { x, z: -z }, { x, z }, { x: -x, z }];
    return corners.map((corner, i) => [corner, corners[(i + 1) % 4]]);
  };
  const { door, window: glazed } = SIZES;
  const swing = doorLines(wallOf(door.width), { offset: door.width / 2, flip: false });
  const hinge = swing[0][0];
  const upright = { x: 0, z: 0, turn: 0 };
  return {
    // One foot square, made as long and thick as each wall.
    wall: { fill: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), lines: lines(outline(1, 1)) },
    door: {
      fill: fill(strip(wallOf(door.width), 0, door.width, HALF_WALL), toRings([hinge, ...swing.slice(1).flatMap(([from, to], i) => (i === 0 ? [from, to] : [to]))])),
      lines: lines([...outline(door.width, wallThickness), ...swing]),
    },
    window: {
      // Twice as thick as the wall. Within it, the lines would leave too little blue to see.
      fill: fill(strip(wallOf(glazed.width), 0, glazed.width, wallThickness)),
      lines: lines(outline(glazed.width, 2 * wallThickness)),
      thin: lines(windowLines(wallOf(glazed.width), { offset: glazed.width / 2 }, wallThickness)),
    },
    stairs: {
      fill: fill(toRings(stairFootprint(upright))),
      lines: lines([...stairLines(upright, false), ...stairArrow(upright)]),
      thin: lines(stairLines(upright, true, count)),
    },
  };
}

// Marks any number of shapes in light blue with dark lines. Returns a function that shows a
// list of them instead of the ones before.
function createMarks(group, templates, wallThickness) {
  const pools = Object.fromEntries(Object.entries(templates).map(([type, { fill, lines, thin }]) => {
    const add = () => {
      const mark = new Group();
      const parts = [new Mesh(fill, selected), new LineSegments2(lines, markLine)];
      if (thin) parts.push(new LineSegments2(thin, thinLine));
      parts.forEach((part, i) => {
        part.renderOrder = ORDER.preview + i;
        part.frustumCulled = false;
      });
      mark.add(...parts);
      // Drawn from the start, with no size, so the first one doesn't wait for the graphics card.
      mark.scale.set(0, 1, 0);
      group.add(mark);
      return mark;
    };
    return [type, { add, marks: [add()] }];
  }));
  return (shapes) => {
    for (const [type, { add, marks }] of Object.entries(pools)) {
      const wanted = shapes.filter((shape) => shape.type === type);
      while (marks.length < wanted.length) marks.push(add());
      marks.forEach((mark, i) => {
        const shape = wanted[i];
        mark.visible = Boolean(shape);
        if (!shape) return;
        mark.position.set(shape.x, 0, shape.z);
        mark.rotation.y = -shape.angle;
        mark.scale.set(shape.length ?? 1, 1, type === 'wall' ? shape.depth ?? wallThickness : shape.mirrored ? -1 : 1);
      });
    }
  };
}

// Shows what someone is drawing, moving or pointing at, and what is selected: shapes in the
// plan, with lengths and the point where the pointer lands in `overlay`, which covers the
// canvas. `bar` holds the buttons for the selection, and `controls` the boxes it keeps clear of.
export function createPreview(view, { overlay, editRow: bar, controls }) {
  const group = new Group();
  group.name = 'Preview';
  let templates, wallThickness, count, markSelection, markPart;
  const marks = new Group();
  group.add(marks);
  function configure(data) {
    const thickness = data.wallThickness ?? SIZES.wallThickness;
    const profile = stairProfile(data);
    if (wallThickness === thickness && count === profile.count) return;
    wallThickness = thickness;
    count = profile.count;
    marks.clear();
    if (templates) Object.values(templates).forEach((parts) =>
      Object.values(parts).forEach((geometry) => geometry.dispose()));
    templates = buildTemplates(thickness, count);
    markSelection = createMarks(marks, templates, thickness);
    markPart = createMarks(marks, templates, thickness);
  }
  configure({});
  const walls = Array.from({ length: PREVIEW_WALLS }, () => {
    const wall = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), selected);
    wall.renderOrder = ORDER.preview;
    // As in createMarks.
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
  const guides = Array.from({ length: 3 }, () => addMark('snap-guide'));
  const spacing = [addMark('snap-spacing'), addMark('snap-spacing')];
  const handles = [addMark('handle'), addMark('handle')];
  const landing = addMark('landing');
  const labels = Array.from({ length: PREVIEW_LENGTHS }, () => addMark('length'));
  // Otherwise the first length would show in another font.
  document.fonts.load('13px "IBM Plex Mono"').catch(() => {});
  view.setPreview(group);

  let shown = null;
  let selection = null;

  const move = (mark, { x, y }) => { mark.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; };

  // A selected part is marked where it goes while it is moved, so not where it was.
  function showSelected() {
    const isShown = selection !== null && !shown?.house;
    markSelection(isShown ? partShapes(selection.house, selection.part) : []);
    handles.forEach((handle, i) => { handle.hidden = !(isShown && selection.ends[i]); });
  }

  return {
    // `preview` comes from the tools, or is null for nothing. `house` is the current one.
    configure,
    show(preview, house) {
      view.canvas.style.cursor = preview?.cursor ?? '';
      if (!preview && !shown) return;
      shown = preview;
      const interval = shown?.intervals?.[0];
      spacing.forEach((label) => {
        label.hidden = !interval;
        if (interval) label.textContent = interval.text;
      });
      guides.forEach((line) => { line.hidden = true; });
      walls.forEach((wall, i) => {
        const line = preview?.walls?.[i];
        wall.visible = Boolean(line);
        if (!line) return;
        const [a, b] = line;
        // Like real walls, it runs on by half its thickness at both ends.
        wall.scale.set(wallLength({ a, b }) + wallThickness, 1, wallThickness);
        wall.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        wall.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      });
      const { opening, stairs, part } = preview ?? {};
      markPart([
        ...(opening ? [openingShape(opening)] : []),
        ...(stairs ? [stairShape(stairs)] : []),
        ...(part ? partShapes(preview.house ?? house, part) : []),
      ]);
      showSelected();
      landing.hidden = !preview?.at;
      landing.classList.toggle('is-joined', Boolean(preview?.at) && preview.at.kind !== 'grid');
      labels.forEach((label, i) => {
        const length = preview?.lengths?.[i];
        label.hidden = !length;
        if (length) label.dataset.dimension = length.label ?? 'Length';
        if (length && label.textContent !== length.text) label.textContent = length.text;
      });
      view.render();
    },

    // Marks the selected part of a house, or nothing when `part` is null.
    showSelection(house, part) {
      const strip = part && stripOf(house, part);
      const wall = part?.kind === 'wall' && house.floors[part.floor].walls.find(({ id }) => id === part.id);
      selection = strip ? { house, part, strip, ends: wall ? [wall.a, wall.b] : [] } : null;
      showSelected();
      view.render();
    },

    // Keeps the marks in place. Runs after each redraw, so they follow panning and zooming.
    place() {
      if (!shown && !selection) return;
      const { left, top, width, height } = view.canvas.getBoundingClientRect();
      const onCanvas = (point) => {
        const { x, y } = view.planToScreen(point);
        return { x: x - left, y: y - top };
      };
      const scale = view.pixelsPerFoot;
      const sizes = labels.map(({ offsetWidth, offsetHeight }) => ({ width: offsetWidth, height: offsetHeight }));
      if (shown?.at) move(landing, onCanvas(shown.at));
      let first;
      shown?.lengths?.forEach(({ from, to }, i) => {
        const at = labelPlace(onCanvas(from), onCanvas(to), wallThickness / 2 * scale, sizes[i], { width, height });
        if (!i) first = at;
        else if (Math.abs(at.x - first.x) < (sizes[0].width + sizes[i].width) / 2 &&
          Math.abs(at.y - first.y) < (sizes[0].height + sizes[i].height) / 2) {
          const gap = (sizes[0].height + sizes[i].height) / 2 + 4;
          at.y = first.y + (first.y < height / 2 ? gap : -gap);
        }
        move(labels[i], at);
      });
      const interval = shown?.intervals?.[0];
      const segments = [...(shown?.guides ?? [])];
      if (interval) {
        const [a, b, c] = interval.points.map(onCanvas);
        const horizontal = interval.axis === 'x';
        segments.push([interval.points[0], interval.points[2]]);
        // Both marks show the same measurement. Check their centres after
        // clamping, since the canvas edge can collapse even a long interval.
        const { offsetWidth: w, offsetHeight: h } = spacing[0];
        const [one, two] = [a, c].map((end) => ({
          x: within((end.x + b.x) / 2 - (horizontal ? 0 : w / 2 + 12), w, width),
          y: within((end.y + b.y) / 2 + (horizontal ? 22 : 0), h, height),
        }));
        if (Math.abs(one.x - two.x) < w + 4 && Math.abs(one.y - two.y) < h + 4) {
          const axis = horizontal ? 'y' : 'x';
          const size = horizontal ? h : w;
          const room = horizontal ? height : width;
          const gap = size + (horizontal ? 4 : 24);
          const shift = one[axis] + gap + size / 2 + EDGE <= room ? gap : -gap;
          two[axis] = within(one[axis] + shift, size, room);
          one[axis] = within(two[axis] - shift, size, room);
        }
        move(spacing[0], one);
        move(spacing[1], two);
      }
      segments.forEach(([from, to], i) => {
        const line = guides[i];
        const a = onCanvas(from), b = onCanvas(to);
        const vertical = Math.abs(a.x - b.x) < 0.01;
        const span = Math.hypot(a.x - b.x, a.y - b.y);
        line.hidden = span < 5;
        line.style.width = (span + 16) + 'px';
        line.style.transform = vertical
          ? `translate(${a.x}px,${Math.min(a.y, b.y) - 8}px) rotate(90deg)`
          : `translate(${Math.min(a.x, b.x) - 8}px,${a.y}px)`;
      });
      if (!selection) return;
      selection.ends.forEach((end, i) => move(handles[i], onCanvas(end)));
      if (selection.ends.length || !bar.classList.contains('picked')) return;
      const size = { width: bar.offsetWidth, height: bar.offsetHeight };
      if (size.width === 0) return;
      const boxes = controls.map((control) => {
        const box = control.getBoundingClientRect();
        return { x: box.x - left + box.width / 2, y: box.y - top + box.height / 2, width: box.width, height: box.height };
      }).filter(({ width: wide }) => wide > 0);
      const { from, to, half } = selection.strip;
      const { x, y } = barPlace({ from: onCanvas(from), to: onCanvas(to), half: half * scale }, size, { width, height }, boxes);
      // Whole pixels keep the text sharp.
      bar.style.setProperty('--part-x', Math.round(x) + 'px');
      bar.style.setProperty('--part-y', Math.round(y - size.height / 2) + 'px');
    },
  };
}
