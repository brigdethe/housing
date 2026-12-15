export const SIZES = {
  wallHeight: 9,
  wallThickness: 0.5,
  slab: 1,
  grid: 0.5,
  openingMargin: 0.5,
  door: { width: 3, height: 7, sill: 0 },
  window: { width: 4, height: 4, sill: 3 },
  stairs: { width: 3, length: 12.5 },
};

// The most a house file holds: how far from the middle, in feet, and how many walls and
// openings on a floor, and stairs. Edits stop there too, so every house can be opened again.
export const LIMITS = { reach: 1000, walls: 2000, openings: 2000, stairs: 200 };

const EPS = 1e-9;

export function createHouse() {
  return {
    version: 1,
    nextId: 1,
    roof: 'none',
    floors: [
      { walls: [], openings: [] },
      { walls: [], openings: [] },
    ],
    stairs: [],
  };
}

export function wallLength(wall) {
  return Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z);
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

// The allowed centre nearest to `offset` for an opening of `type`, or null when
// the wall has no room. Equally near centres resolve to the lower one.
export function findOpeningSlot(floorData, wallId, type, offset, ignoreId) {
  const wall = floorData.walls.find((w) => w.id === wallId);
  if (!wall) return null;
  const width = SIZES[type].width;
  const lo = SIZES.openingMargin + width / 2;
  const hi = wallLength(wall) - SIZES.openingMargin - width / 2;
  if (lo > hi + EPS) return null;

  // Open intervals of centres that would overlap an existing opening.
  const blocked = floorData.openings
    .filter((o) => o.wallId === wallId && o.id !== ignoreId)
    .map((o) => {
      const reach = (width + SIZES[o.type].width) / 2;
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
