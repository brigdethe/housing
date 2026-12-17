export const SIZES = {
  wallHeight: 9,
  wallThickness: 0.5,
  slab: 1,
  column: 1,
  rail: 0.12,
  grid: 0.5,
  openingMargin: 0.5,
  door: { width: 3, height: 7, sill: 0 },
  window: { width: 4, height: 4, sill: 3 },
  stairs: { width: 3, length: 12.5 },
};

// The most a house file holds: how far from the middle, in feet, and how many walls and
// openings on a floor, and stairs. Edits stop there too, so every house can be opened again.
export const LIMITS = { reach: 1000, walls: 2000, openings: 2000, stairs: 200, columns: 200, balconies: 100, outside: 500 };

export const FLOOR_LIMITS = { wallThickness: [0.25, 1], wallHeight: [8, 16] };
// How high a single wall can be. `step` is what pulling it moves by.
export const WALL_HEIGHTS = { min: 1, max: 16, step: 0.5 };
export const validSize = (key, value) => Number.isFinite(value) &&
  value >= FLOOR_LIMITS[key][0] && value <= FLOOR_LIMITS[key][1];

export function elevations(house) {
  const levels = [0];
  for (const { wallHeight = SIZES.wallHeight } of house.floors) {
    levels.push(levels.at(-1) + wallHeight + SIZES.slab);
  }
  return levels;
}

const EPS = 1e-9;

// Holes cut in walls, in the size they start with. Unlike doors and windows, every one has
// its own `width`, `height` and `sill`. This much wall stays above them.
export const CUTOUTS = {
  arch: { width: 4, height: 7, sill: 0 },
  circle: { width: 3, height: 3, sill: 3 },
  rectangle: { width: 4, height: 4, sill: 3 },
};
export const LINTEL = 0.5;
export const SMALLEST_CUTOUT = 1;
export const isCutout = ({ type }) => Object.hasOwn(CUTOUTS, type);

// The width, height and sill of an opening, or of every door or window when given its type.
export const sizeOf = (opening) => SIZES[opening.type ?? opening] ?? opening;

// Moves a hole down until its top is at `cap` at most, and then makes it smaller.
export function fitUnder(opening, cap) {
  const height = Math.min(opening.height, cap);
  const sill = Math.min(opening.sill, cap - height);
  if (height === opening.height && sill === opening.sill) return opening;
  return { ...opening, height, sill, ...(opening.type === 'circle' && { width: height }) };
}

// Adding 0 turns -0 into 0.
export const onGrid = (value) => Math.round(value / SIZES.grid) * SIZES.grid + 0;
export const distance = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

export function createHouse() {
  return {
    version: 2,
    nextId: 1,
    roof: 'none',
    floors: [
      { walls: [], openings: [] },
    ],
    stairs: [],
  };
}

export function wallLength(wall) {
  return distance(wall.a, wall.b);
}

export function pointOnWall(wall, offset) {
  const length = wallLength(wall);
  if (length === 0) return { x: wall.a.x, z: wall.a.z };
  const t = offset / length;
  return {
    x: wall.a.x + (wall.b.x - wall.a.x) * t,
    z: wall.a.z + (wall.b.z - wall.a.z) * t,
  };
}

// The direction from one point to another.
export const unit = (from, to) => {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  return { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
};
// The point `ahead` along a direction from `p`, and `aside` a quarter turn clockwise from it.
export const step = (p, direction, ahead, aside) => ({
  x: p.x + direction.x * ahead - direction.z * aside,
  z: p.z + direction.z * ahead + direction.x * aside,
});

// Where a door turns, where it closes, and where its edge is when it stands open. It matches
// the 3D door: the hinge is nearer the wall's start and the door opens towards (-dz, dx),
// or the other end and the other side when flipped.
export function doorSwing(wall, { offset, flip, mirrored }) {
  const along = unit(wall.a, wall.b);
  const { width } = SIZES.door;
  const way = flip ? -1 : 1;
  const hinge = pointOnWall(wall, offset - (way * width) / 2);
  return { hinge, latch: pointOnWall(wall, offset + (way * width) / 2), open: step(hinge, along, 0, way * width * (mirrored ? -1 : 1)) };
}

const ARC_STEPS = 24;

// How a door shows on the plan: its leaf, standing open, and the arc it turns through.
export function doorLines(wall, door) {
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

// The uphill direction on the plan for each quarter turn.
export const UPHILL = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }];

// The corners of a flight on the plan, clockwise from the bottom step's left.
export function stairFootprint(stairs) {
  const [long, wide] = [SIZES.stairs.length / 2, SIZES.stairs.width / 2];
  return [[-long, -wide], [long, -wide], [long, wide], [-long, wide]].map(([ahead, aside]) =>
    step(stairs, UPHILL[stairs.turn], ahead, aside));
}

// The allowed centre nearest to `offset` for an opening, or null when the wall has no room.
// `type` is 'door', 'window' or an opening with its own size. Equally near centres resolve to the lower one.
export function findOpeningSlot(floorData, wallId, type, offset, ignoreId) {
  const wall = floorData.walls.find((w) => w.id === wallId);
  if (!wall) return null;
  const { width } = sizeOf(type);
  const lo = SIZES.openingMargin + width / 2;
  const hi = wallLength(wall) - SIZES.openingMargin - width / 2;
  if (lo > hi + EPS) return null;

  // Open intervals of centres that would overlap an existing opening.
  const blocked = floorData.openings
    .filter((o) => o.wallId === wallId && o.id !== ignoreId)
    .map((o) => {
      const reach = (width + sizeOf(o).width) / 2;
      return [o.offset - reach, o.offset + reach];
    });
  const isFree = (c) => c >= lo - EPS && c <= hi + EPS && !blocked.some(([s, e]) => c > s + EPS && c < e - EPS);

  const candidates = [Math.min(hi, Math.max(lo, offset)), lo, hi];
  for (const [s, e] of blocked) candidates.push(s, e);

  let best = null;
  for (const c of candidates) {
    if (!isFree(c)) continue;
    const clamped = Math.min(hi, Math.max(lo, c));
    const gap = Math.abs(clamped - offset);
    const bestGap = best === null ? Infinity : Math.abs(best - offset);
    if (gap < bestGap - EPS || (Math.abs(gap - bestGap) <= EPS && clamped < best)) best = clamped;
  }
  return best;
}

export const accessoryList = { column: 'columns', balcony: 'balconies' };

export function accessoryCorners(kind, item) {
  const r = SIZES.column / 2;
  const a = kind === 'column' ? { x: item.x - r, z: item.z - r } : item.a;
  const b = kind === 'column' ? { x: item.x + r, z: item.z + r } : item.b;
  return [a, { x: b.x, z: a.z }, b, { x: a.x, z: b.z }];
}
