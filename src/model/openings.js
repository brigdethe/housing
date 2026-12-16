import { BoxGeometry, ExtrudeGeometry, Group, LineSegments, Mesh, Path, PlaneGeometry, Shape, Vector2 } from 'three';
import { SIZES, isCutout, pointOnWall, sizeOf, unit } from '../house.js';
import { cutoutCorners, cutoutFace, cutoutLines } from './cutout-shape.js';
import { glass, ink, outlined, white } from './ink.js';

// Door and window parts. Nothing reaches further than 0.15 ft from the wall.
const FRAME = { width: 0.2 };
const BAR = { width: 0.12, depth: 0.2 };
const LEAF = 0.15;
const HANDLE = { size: 0.15, depth: 0.7, height: 3, inset: 0.3 };
const HINGE = { width: 0.12, height: 0.4, depth: 0.1, heights: [1, 5.8] };

const rectangle = (left, bottom, right, top) =>
  [[left, bottom], [right, bottom], [right, top], [left, top]].map(([x, y]) => new Vector2(x, y));

// A flat shape given thickness, centred on the middle of the wall.
const thicken = (shape, depth) => new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);

// Doors and windows are built along x with their middle at 0, standing on the floor.
// A door's hinges are on its -x side, the end nearer the wall's start, and show on the
// +z face, the side it opens towards. Flipping turns the whole door half round.
function buildDoor(depth) {
  const door = new Group();
  const side = SIZES.door.width / 2;
  const { height } = SIZES.door;
  const inside = side - FRAME.width;
  const frame = new Shape([
    [-side, 0], [-inside, 0], [-inside, height - FRAME.width], [inside, height - FRAME.width], [inside, 0],
    [side, 0], [side, height], [-side, height],
  ].map(([x, y]) => new Vector2(x, y)));
  outlined(door, thicken(frame, depth)).name = 'Frame';

  const leafHeight = height - FRAME.width;
  outlined(door, new BoxGeometry(2 * inside, leafHeight, LEAF), [0, leafHeight / 2, 0]);
  outlined(door, new BoxGeometry(HANDLE.size, HANDLE.size, HANDLE.depth), [inside - HANDLE.inset, HANDLE.height, 0]).name = 'Handle';
  for (const y of HINGE.heights) {
    const hinge = new BoxGeometry(HINGE.width, HINGE.height, HINGE.depth);
    outlined(door, hinge, [-inside + HINGE.width / 2, y, (LEAF + HINGE.depth) / 2]).name = 'Hinge';
  }
  return door;
}

function buildWindow(depth) {
  const window = new Group();
  const { width, height, sill } = SIZES.window;
  const [x, y] = [width / 2, height / 2];
  const [insideX, insideY] = [x - FRAME.width, y - FRAME.width];
  const bar = BAR.width / 2;
  const middle = [0, sill + y, 0];

  const frame = new Shape(rectangle(-x, -y, x, y));
  frame.holes = [new Path(rectangle(-insideX, -insideY, insideX, insideY))];
  outlined(window, thicken(frame, depth), middle);

  // One cross, so no lines show where the bars meet.
  const cross = new Shape([
    [-bar, -insideY], [bar, -insideY], [bar, -bar], [insideX, -bar], [insideX, bar], [bar, bar],
    [bar, insideY], [-bar, insideY], [-bar, bar], [-insideX, bar], [-insideX, -bar], [-bar, -bar],
  ].map(([px, py]) => new Vector2(px, py)));
  outlined(window, thicken(cross, BAR.depth), middle);
  outlined(window, new PlaneGeometry(2 * insideX, 2 * insideY), middle, glass);
  return window;
}

// The wall round a hole and its lines. The hole itself is a face that never shows, so that a
// tap can tell which hole it went through.
export const HOLE_LAYER = 1;
function buildCutout(cutout, thickness) {
  const group = new Group();
  for (const geometry of cutoutCorners(cutout, thickness)) group.add(new Mesh(geometry, white));
  group.add(new LineSegments(cutoutLines(cutout, thickness), ink));
  const hole = new Mesh(cutoutFace(cutout), white);
  hole.name = 'Hole';
  hole.layers.set(HOLE_LAYER);
  hole.userData.openingId = cutout.id;
  group.add(hole);
  return group;
}

export function addOpeningParts(group, wall, opening, base, { wallTop, fillers, wallHeight: WALL, wallThickness }) {
  const depth = wallThickness + 0.1;
  const { x, z } = pointOnWall(wall, opening.offset);
  const along = unit(wall.a, wall.b);
  const turn = Math.atan2(-along.z, along.x);
  const place = (object, y, extraTurn = 0) => {
    object.position.set(x, y, z);
    object.rotation.y = turn + extraTurn;
    object.userData.wallId = wall.id;
    group.add(object);
  };

  const isDoor = opening.type === 'door';
  const isHole = isCutout(opening);
  const part = isHole ? buildCutout(opening, wallThickness) : isDoor ? buildDoor(depth) : buildWindow(depth);
  part.name = isHole ? 'Cutout' : isDoor ? 'Door' : 'Window';
  if (opening.mirrored) part.scale.z = -1;
  place(part, base, opening.flip ? Math.PI : 0);

  const { width, height, sill } = sizeOf(opening);
  // Fillers have no lines, so they read as part of the wall around them.
  const fill = (from, to) => {
    const geometry = new BoxGeometry(width, to - from, wallThickness);
    // A box's third side is its top.
    const material = to === WALL ? [white, white, wallTop, white, white, white] : white;
    const filler = new Mesh(geometry, material);
    place(filler, base + (from + to) / 2);
    fillers.push(filler);
  };
  if (WALL > sill + height) fill(sill + height, WALL);
  if (sill > 0) fill(0, sill);
}
