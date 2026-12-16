import { changeFloor } from './edits.js';
import { ceilingOf, wallHeights } from './heights.js';
import { CUTOUTS, LINTEL, SIZES, SMALLEST_CUTOUT, findOpeningSlot, fitUnder, isCutout, sizeOf, wallLength } from './house.js';

// Holes in walls, in the shape of an arch, a circle or a rectangle. On the house they are
// openings with their own width, height and sill.

const EPS = 1e-6;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// How high the top of a hole in a wall may be.
export const cutoutCap = (house, floor, wallId) =>
  Math.min(ceilingOf(house.floors[floor]), wallHeights(house)[floor].get(wallId)) - LINTEL;

// The free part of a wall round a point, between its ends and the openings beside it.
function freeSpan({ walls, openings }, { id, wallId, offset }) {
  let [from, to] = [SIZES.openingMargin, wallLength(walls.find((wall) => wall.id === wallId)) - SIZES.openingMargin];
  for (const other of openings) {
    if (other.wallId !== wallId || other.id === id) continue;
    const half = sizeOf(other).width / 2;
    if (other.offset < offset) from = Math.max(from, other.offset + half);
    else to = Math.min(to, other.offset - half);
  }
  return [from, to];
}

// Adds a hole near a point of a wall. It starts smaller where its usual size has no room.
export function addCutout(house, floor, type, wallId, offset) {
  const data = house.floors[floor];
  const wall = data.walls.find(({ id }) => id === wallId);
  if (!CUTOUTS[type] || !wall) return house;
  const cap = cutoutCap(house, floor, wallId);
  if (cap < SMALLEST_CUTOUT - EPS) return house;
  const usual = CUTOUTS[type];
  for (let width = usual.width; width >= SMALLEST_CUTOUT; width -= SIZES.grid) {
    const size = fitUnder({ type, width, height: type === 'circle' ? width : usual.height, sill: usual.sill }, cap);
    const slot = findOpeningSlot(data, wallId, size, offset);
    if (slot === null) continue;
    const opening = { id: `o${house.nextId}`, wallId, offset: slot, flip: false, ...size };
    return changeFloor(house, floor, { openings: [...data.openings, opening] }, house.nextId + 1);
  }
  return house;
}

// Changes any of a hole's `type`, `width`, `height`, `sill` and `offset`, as far as there is room.
export function changeCutout(house, floor, id, changes) {
  const data = house.floors[floor];
  const old = data.openings.find((opening) => opening.id === id);
  if (!old || !isCutout(old)) return house;
  const numbers = ['width', 'height', 'sill', 'offset'].filter((key) => changes[key] !== undefined);
  if (numbers.some((key) => !Number.isFinite(changes[key])) || (changes.type && !CUTOUTS[changes.type])) return house;
  const cap = cutoutCap(house, floor, old.wallId);
  const next = { ...old, ...changes };
  if (next.type === 'circle') {
    if (old.type !== 'circle') {
      const size = Math.min(next.width, next.height);
      next.sill += (next.height - size) / 2;
      next.width = next.height = size;
    } else next.width = next.height = changes.width ?? changes.height ?? old.width;
  }
  const resizes = next.width !== old.width;
  const [from, to] = freeSpan(data, old);
  next.width = clamp(next.width, SMALLEST_CUTOUT, to - from);
  next.sill = clamp(next.sill, 0, cap - SMALLEST_CUTOUT);
  if (next.type === 'circle') {
    next.width = next.height = Math.min(next.width, cap);
    next.sill = Math.min(next.sill, cap - next.height);
  } else if (changes.height !== undefined) next.height = clamp(next.height, SMALLEST_CUTOUT, cap - next.sill);
  else {
    next.height = Math.min(next.height, cap);
    next.sill = Math.min(next.sill, cap - next.height);
  }
  if (resizes) next.offset = clamp(next.offset, from + next.width / 2, to - next.width / 2);
  else {
    const slot = findOpeningSlot(data, old.wallId, next, next.offset, id);
    if (slot === null) return house;
    next.offset = slot;
  }
  return changeFloor(house, floor, { openings: data.openings.map((opening) => (opening === old ? next : opening)) });
}

// How wide a hole is for someone of this height walking through it. Holes above the floor
// and circles have no way through.
export function walkingWidth({ type, width, height, sill }, tall) {
  if (sill > 0 || type === 'circle' || height < tall) return 0;
  if (type === 'rectangle') return width;
  const rise = Math.min(width / 2, height);
  const above = tall - (height - rise);
  return above <= 0 ? width : width * Math.sqrt(1 - (above / rise) ** 2);
}
