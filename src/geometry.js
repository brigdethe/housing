import { stairContact } from './stairs.js';
import clipping from 'polygon-clipping';
import { SIZES, UPHILL, accessoryCorners, doorLines, doorSwing, stairFootprint, step, wallLength } from './house.js';
import { strip, toRings } from './model/shapes.js';
import { fittedWalls } from './model/wall-plan.js';
import { balconyEdges, difference, unsupported } from './support.js';
import { findOutlines } from './rooms.js';
import { nearestOnLine } from './walls.js';

const pieces = new WeakMap();
function solids(walls, thickness) {
  const old = pieces.get(walls);
  if (old && old.thickness === thickness) return old.polygons;
  const polygons = fittedWalls(walls, thickness);
  pieces.set(walls, { thickness, polygons });
  return polygons;
}

// Clip to the two rays first. The nearest edge in this quadrant must
// enter the true sweep radius, even between samples of the displayed arc.
function swingHits(walls, host, door, thickness, obstacles) {
  const { hinge, latch, open } = doorSwing(host, door);
  const far = { x: open.x + latch.x - hinge.x, z: open.z + latch.z - hinge.z };
  const square = toRings([hinge, latch, far, open]);
  const radius = SIZES.door.width;
  return [...solids(walls, thickness), ...obstacles].flatMap((piece, i) => {
    if (walls[i] === host || piece[0].every(([x, z]) => x < hinge.x - radius) ||
        piece[0].every(([x, z]) => x > hinge.x + radius) ||
        piece[0].every(([x, z]) => z < hinge.z - radius) ||
        piece[0].every(([x, z]) => z > hinge.z + radius)) return [];
    return clipping.intersection(square, piece).filter(([ring]) => {
      const points = ring.map(([x, z]) => ({ x, z }));
      return points.slice(1).some((b, j) => nearestOnLine(hinge, points[j], b).gap < radius - 1e-6);
    });
  });
}

function swingObstacles(walls, posts, balconies = []) {
  if (!balconies.length) return posts;
  const rails = balconies.flatMap((item) => balconyEdges(walls, item).rails);
  return [...posts, ...rails.map(([a, b]) => strip({ a, b }, 0, wallLength({ a, b }), SIZES.rail / 2))];
}

export function preferFlip(walls, host, door, thickness, columns = [], balconies) {
  if (door.type !== 'door') return false;
  const posts = columns.map((p) => toRings(accessoryCorners('column', p)));
  const obstacles = swingObstacles(walls, posts, balconies);
  return swingHits(walls, host, door, thickness, obstacles).length > 0 &&
    !swingHits(walls, host, { ...door, flip: true }, thickness, obstacles).length;
}

const hole = (s) => toRings(stairFootprint(s));
const hits = (target, obstacles) => obstacles.flatMap((other) => clipping.intersection(target, other));

export function overlap(floor, areas) {
  return { floor, areas, message: 'Stairs overlap on Floor ' + (floor + 1) + '. Move one flight clear of the other.' };
}

function accessoryConflicts(issues, house, floor, posts) {
  const { columns = [], balconies = [], walls, wallThickness } = house.floors[floor];
  if (!columns.length && !balconies.length) return;
  const holes = house.stairs.filter((s) => s.floor === floor || s.floor + 1 === floor).map(hole);
  const report = (id, areas, message) => {
    if (areas.length) issues.push({ floor, areas, key: JSON.stringify(['obstacle', id]), message });
  };
  const pieces = solids(walls, wallThickness);
  posts.forEach((post, i) => {
    report(columns[i].id, hits(post, [...holes, ...pieces, ...posts.slice(0, i)]),
      'Keep columns clear of walls, stairs and other columns on Floor ' + (floor + 1) + '.');
  });
  if (!balconies.length) return;
  const obstacles = [...holes, ...posts, ...findOutlines(walls).map(toRings)];
  for (const item of balconies) {
    const deck = toRings(accessoryCorners('balcony', item));
    const { hosts } = balconyEdges(walls, item);
    if (!floor || !hosts.length) {
      report(item.id, [deck], 'Attach a full balcony side to a horizontal or vertical outside wall upstairs.');
    } else {
      // Deck corners are drawn on centrelines. Only the part embedded
      // in the host wall (including joined ends) may overlap solid walls.
      const half = (wallThickness ?? SIZES.wallThickness) / 2;
      const joints = hosts.map(([a, b]) => strip({ a, b }, 0, wallLength({ a, b }), half));
      const exposed = difference([deck], joints);
      report(item.id, [...hits(exposed, pieces), ...hits(deck, obstacles)],
        'Keep the balcony clear of rooms, walls, columns, stairs and other balconies.');
    }
    obstacles.push(deck);
  }
}

// Hard conflicts apply at commit time. Track their locations separately
// so an old plan can be fixed one obstruction at a time.
export function collisions(house) {
  const issues = [];
  for (const [floor, { walls, openings, wallThickness: thickness }] of house.floors.entries()) {
    const posts = (house.floors[floor].columns ?? []).map((p) => toRings(accessoryCorners('column', p)));
    accessoryConflicts(issues, house, floor, posts);
    const flights = house.stairs.filter((s) => s.floor === floor);
    for (const [i, s] of flights.entries()) {
      for (const other of flights.slice(i + 1)) {
        const areas = clipping.intersection(hole(s), hole(other));
        if (areas.length) issues.push({ ...overlap(floor, areas), key: JSON.stringify([s.id, other.id]) });
      }
      for (const upper of house.stairs.filter((t) => t.floor === floor + 1)) {
        const areas = stairContact(house.floors, s, upper);
        if (areas.length) issues.push({
          floor, areas, key: JSON.stringify([s.id, upper.id]),
          message: 'Stairs on Floor ' + (floor + 1) + ' meet the flight above. Move or rotate one flight.',
        });
      }
      for (const at of [floor, floor + 1]) {
        const areas = hits(hole(s), solids(house.floors[at].walls, house.floors[at].wallThickness));
        if (areas.length) issues.push({
          floor: at, areas, key: 'stairs-' + s.id,
          message: 'Wall crosses stairs on Floor ' + (at + 1) + '. Move the wall or the stairs on Floor ' + (floor + 1) + '.',
        });
      }
    }
    const obstacles = swingObstacles(walls, posts, house.floors[floor].balconies);
    for (const door of openings) {
      if (door.type !== 'door') continue;
      const host = walls.find((w) => w.id === door.wallId);
      const areas = swingHits(walls, host, door, thickness, obstacles);
      if (areas.length) issues.push({
        floor, areas, lines: doorLines(host, door), key: JSON.stringify([door.id, doorSwing(host, door)]),
        message: 'Door swing blocked on Floor ' + (floor + 1) + '. Try Select and Flip, or move the door or wall.',
      });
    }
  }
  return issues;
}

export function newCollision(before, after) {
  return after.find(({ floor, key, areas }) => {
    const old = before.find((issue) => issue.floor === floor && issue.key === key);
    return !old || areas.some((area) => difference([area], old.areas).length);
  });
}

// A one-foot step beyond the uphill edge, across the full stair width.
function landing(s) {
  const [, a, b] = stairFootprint(s);
  const ahead = (p) => step(p, UPHILL[s.turn], 1, 0);
  return toRings([a, ahead(a), ahead(b), b]);
}

// These gaps are normal while drawing. Only require closure for 3D.
export function incomplete(levels) {
  for (const level of levels.slice(1)) {
    const { floor, walls, shape } = level;
    const lines = unsupported(shape, walls.map(({ a, b }) => [a, b])).lines;
    if (lines.length) return {
      floor, lines, message: 'Floor ' + (floor + 1) + ' needs a slab. Close the walls around the red lines before using 3D.',
    };
  }
}

// Stairs that lead nowhere yet. 3D still shows them, with a notice.
export function unfinishedStairs(levels) {
  for (const level of levels.slice(1)) {
    const { floor, walls, shape } = level;
    const incoming = levels[floor - 1].stairs;
    for (const s of incoming) {
      const stepOff = landing(s);
      const areas = [
        ...difference([hole(s)], shape),
        ...difference([stepOff], shape),
        ...hits(stepOff, [
          ...solids(walls, level.wallThickness),
          ...(level.columns ?? []).map((p) => toRings(accessoryCorners('column', p))),
          ...incoming.filter((t) => t !== s).map(hole), ...level.stairs.map(hole),
        ]),
      ];
      if (areas.length) return {
        floor, areas: [...areas, stepOff], message: 'Stairs need a landing on Floor ' + (floor + 1) +
          '. Open that floor in Plan and close walls around them, with 1 ft clear at the top.',
      };
    }
  }
}
