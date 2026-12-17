import clipping from 'polygon-clipping';
import { walkingWidth } from './cutouts.js';
import { SIZES, UPHILL, elevations, isCutout, pointOnWall, step, unit } from './house.js';
import { joinWalls, outerArea } from './model/wall-plan.js';
import { toRings } from './model/shapes.js';
import { canopiesOf, createTerrain, partsOf, stepRails, stepsOf } from './outside.js';
import { balconyEdges } from './support.js';
import { stairProfile } from './stairs.js';
import { contains } from './rooms.js';

// Feet. A 6 ft body fits the 6.8 ft clear doorway.
const radius = 0.72;
const height = 6;
const half = SIZES.stairs.width / 2;
const length = SIZES.stairs.length;

// Keep the nearest contact normal so a blocked step can slide along a diagonal.
function contact(p, edges, margin) {
  let best = margin * margin, hit = null;
  for (const { a, dx, dz, square } of edges) {
    const x = p.x - a.x, z = p.z - a.z;
    const t = Math.min(1, Math.max(0, (x * dx + z * dz) / square));
    const nx = x - dx * t, nz = z - dz * t;
    const d = nx * nx + nz * nz;
    if (d < best) {
      best = d;
      hit = { x: nx, z: nz };
    }
  }
  return hit;
}

function area(polygons) {
  const loops = polygons.map((poly) => poly.map((ring) => ring.map(([x, z]) => ({ x, z }))));
  const edges = [];
  for (const ring of loops.flat()) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    if (dx || dz) edges.push({ a, dx, dz, square: dx * dx + dz * dz });
  });
  return {
    loops, edges,
    inside: (p) => loops.some(([outer, ...holes]) => contains(outer, p) && !holes.some((h) => contains(h, p))),
  };
}

// How high someone steps up or down without stairs.
const HOP = 0.75;

// What blocks the way outside: railings, posts, trunks and bushes.
function obstacles(house) {
  const runs = [
    ...stepsOf(house).filter(({ rail }) => rail).flatMap(stepRails),
    ...partsOf(house).filter(({ type }) => type === 'railing').map(({ a, b }) => [a, b]),
  ];
  const strips = runs.map(([a, b]) => {
    const ahead = unit(a, b);
    const far = Math.hypot(b.x - a.x, b.z - a.z);
    return [[0, -0.08], [far, -0.08], [far, 0.08], [0, 0.08]].map(([x, z]) => step(a, ahead, x, z));
  });
  const around = ({ x, z }, r) => [{ x: x - r, z: z - r }, { x: x + r, z: z - r }, { x: x + r, z: z + r }, { x: x - r, z: z + r }];
  const posts = canopiesOf(house).flatMap((canopy) => canopy.posts.map((p) => around(p, 0.2)));
  const plants = partsOf(house).filter(({ size }) => size)
    .map((part) => around(part, part.type === 'tree' ? part.size * 0.022 + 0.12 : part.size * 0.35));
  return [...strips, ...posts, ...plants].map(toRings);
}

function level(data, extra) {
  const { walls, openings, balconies = [], columns = [], wallThickness = SIZES.wallThickness } = data;
  const doors = openings.filter((o) => o.type === 'door');
  // Holes a person fits through, as wide as they are at that person's head.
  const passages = openings.filter(isCutout).map((o) => ({ ...o, width: walkingWidth(o, height) }))
    .filter(({ width }) => width > 2 * radius);
  const solids = [...joinWalls({ ...data, openings: [...doors, ...passages] }).cut, ...extra];
  const decks = outerArea(walls, wallThickness);
  const targets = [];
  function box(a, b, pad) {
    solids.push(toRings([{ x: a.x - pad, z: a.z - pad }, { x: b.x + pad, z: a.z - pad },
      { x: b.x + pad, z: b.z + pad }, { x: a.x - pad, z: b.z + pad }]));
  }
  for (const column of columns) box(column, column, SIZES.column / 2);
  for (const item of balconies) {
    const { a, b } = item;
    decks.push(toRings([a, { x: b.x, z: a.z }, b, { x: a.x, z: b.z }]));
    for (const [p, q] of balconyEdges(walls, item).rails) {
      box({ x: Math.min(p.x, q.x), z: Math.min(p.z, q.z) },
        { x: Math.max(p.x, q.x), z: Math.max(p.z, q.z) }, SIZES.rail / 2);
    }
  }
  for (const { wallId, offset } of passages) targets.push(pointOnWall(walls.find((w) => w.id === wallId), offset));
  for (const door of doors) {
    const wall = walls.find((w) => w.id === door.wallId);
    const center = pointOnWall(wall, door.offset);
    targets.push(center);
    const along = unit(wall.a, wall.b);
    const depth = (wallThickness + 0.1) / 2;
    for (const side of [-1, 1]) {
      const at = (x, z) => step(center, along, x * side, z);
      solids.push(toRings([at(1.3, depth), at(1.5, depth), at(1.5, -depth), at(1.3, -depth)]));
    }
  }
  // Merge the seam across balcony thresholds. If the polygon library
  // cannot resolve it, keep the original edges and stop short of the seam.
  let surface = decks;
  if (decks.length > 1) {
    try { surface = clipping.union(...decks); } catch { /* Use separate decks. */ }
  }
  return { targets, solid: area(solids), deck: area(surface) };
}

function coordinates(p, flight) {
  const x = p.x - flight.x, z = p.z - flight.z;
  const u = flight.up;
  return { along: length / 2 + x * u.x + z * u.z, across: Math.abs(z * u.x - x * u.z) };
}

export function createWalk(house) {
  const levels = elevations(house);
  const floors = house.floors.map((data, i) => level(data, i === 0 ? obstacles(house) : []));
  const terrain = createTerrain(house);
  // Downstairs the floor ends at the walls. A house with nothing outside is level with its ground.
  const surface = (floor, p) => (floor === 0 && house.outside && !floors[0].deck.inside(p) ? terrain(p) : levels[floor]);
  const flights = house.stairs.map((s) => ({
    ...s, up: UPHILL[s.turn], base: levels[s.floor], ...stairProfile(house.floors[s.floor]),
  }));

  // Resolve the surface connected to the previous foot height. A hole can
  // contain several flights in plan. Never snap to one on another storey.
  function attempt(previous, p) {
    let floor = previous.floor;
    let y = surface(floor, p);
    let run = null;
    const reach = floor === 0 && previous.y < 0 ? HOP : 0.22;
    for (const flight of flights) {
      const { along, across } = coordinates(p, flight);
      if (across >= half || along < 0 || along > length) continue;
      const top = flight.base + along / length * flight.rise;
      if (Math.abs(previous.y - top) <= reach) {
        run = flight;
        floor = flight.floor;
        y = top;
        break;
      }
    }
    if (!run && previous.flight != null) {
      const flight = flights[previous.flight];
      const { along } = coordinates(p, flight);
      if (along >= length) floor = flight.floor + 1;
      else if (along > 0) return flight.up.x ? { z: 1, x: 0 } : { x: 1, z: 0 };
      y = surface(floor, p);
      if (Math.abs(previous.y - y) > (floor === 0 ? HOP : 0.22)) return true;
    } else if (!run && Math.abs(previous.y - y) > HOP) return true;
    const { deck } = floors[floor];
    if (floor && !run) {
      const edge = contact(p, deck.edges, radius);
      if (edge || !deck.inside(p)) return edge || true;
    }
    for (const flight of flights) {
      const { along, across } = coordinates(p, flight);
      const side = { x: -flight.up.z, z: flight.up.x };
      if (flight === run) {
        if (across > half - radius) return side;
        continue;
      }
      if (along <= -radius || along >= length + radius || across >= half + radius) continue;
      // Landings connect at the ends only, with room for the body to
      // overlap the lip before its centre reaches the first or last step.
      if (flight.floor + 1 === floor && !run && along >= 0 && along < length) return side;
      if (y >= flight.base + flight.rise || y + height <= flight.base + flight.soffit(along - radius)) continue;
      if (flight.floor === floor && !run && along <= 0 && across <= half - radius) continue;
      return along > 0 && along < length ? side : flight.up;
    }
    // The stair sides are inset a radius from the slab opening. On
    // flat decks even the lowest legal eave clears the body (8 - 1 ft).
    for (let i = floor; i < floors.length && levels[i] < y + height; i++) {
      const { solid } = floors[i];
      const hit = contact(p, solid.edges, radius);
      if (hit || solid.inside(p)) return hit || true;
    }
    return { ...previous, ...p, floor, y, flight: run ? flights.indexOf(run) : null };
  }

  function move(position, dx, dz) {
    const count = Math.ceil(Math.hypot(dx, dz) / 0.12);
    for (let i = 0; i < count; i++) {
      const x = dx / count, z = dz / count;
      const tryStep = (a, b) => attempt(position, { x: position.x + a, z: position.z + b });
      let next = tryStep(x, z);
      if (next.y == null) {
        const d = next.x ** 2 + next.z ** 2;
        if (d) {
          const dot = (x * next.x + z * next.z) / d;
          next = tryStep(x - dot * next.x, z - dot * next.z);
        }
        if (next.y == null && x && z) {
          next = tryStep(x, 0);
          if (next.y == null) next = tryStep(0, z);
        }
        if (next.y == null) break;
      }
      position = next;
    }
    return position;
  }

  function start(floor = 0) {
    const { deck, targets } = floors[floor];
    const y = levels[floor];
    const valid = (p) => deck.inside(p) && !contact(p, deck.edges, radius) &&
      attempt({ floor, y }, p).y === y && !flights.some((f) => {
        const { along, across } = coordinates(p, f);
        return (f.floor === floor || f.floor + 1 === floor) && across <= half && along >= 0 && along <= length;
      });
    const face = (p, q, pitch) => ({ ...p, floor, y, yaw: Math.atan2(q.x - p.x, p.z - q.z), pitch });
    for (const f of flights) {
      const up = f.floor === floor;
      if (!up && f.floor + 1 !== floor) continue;
      for (const distance of [5, 3, 1.5, 0.9]) {
        const p = step(f, f.up, (length / 2 + distance) * (up ? -1 : 1), 0);
        if (valid(p)) return face(p, f, up ? -0.12 : -0.72);
      }
    }
    for (const [ring] of deck.loops) {
      const xs = ring.map((p) => p.x), zs = ring.map((p) => p.z);
      const x = Math.min(...xs), z = Math.min(...zs);
      const w = Math.max(...xs) - x, h = Math.max(...zs) - z;
      if (Math.min(w, h) < radius * 2) continue;
      for (const n of [1, 3, 7, 15, 31]) {
        for (let i = 0; i < n * n; i++) {
          const p = { x: x + (i % n + 0.5) * w / n, z: z + (Math.floor(i / n) + 0.5) * h / n };
          if (valid(p)) return face(p, targets[0] ?? { x: x + w, z }, -0.18);
        }
      }
    }
    return null;
  }
  return { start, move, outlines: (floor) => floors[floor].solid.loops };
}
