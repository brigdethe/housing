import { LIMITS, SIZES, distance, isCutout, pointOnWall, sizeOf, step, unit } from './house.js';
import { outerArea } from './model/wall-plan.js';
import { contains, findOutlines } from './rooms.js';

// What stands outside a house. Steps and porch roofs are kept on the opening they belong to,
// and railings on their wall or balcony, so they follow every edit of those. Parts that stand
// on their own, the grass and how high the house stands are in `house.outside`.

export const RAIL_STYLES = ['bars', 'posts', 'glass'];
export const CANOPY_STYLES = ['flat', 'gable'];
export const TREE_STYLES = ['round', 'pine'];
export const RAIL_HEIGHT = 3;
// Walls up to this high can carry a railing.
export const RAIL_WALL = 6;
// How far the house stands above the ground. `usual` is for houses nobody set it for, and
// `withSteps` is what their first steps make of it.
export const RAISED = { min: 0.5, max: 4, usual: 0.5, withSteps: 2 };
// The sizes people can give each part.
export const RANGES = {
  steps: { width: [2, 40], landing: [2, 12] },
  canopy: { width: [2, 40], depth: [1, 12] },
  path: { width: [2, 12] },
  railing: {},
  tree: { size: [5, 40] },
  bush: { size: [1, 8] },
};
const STYLES = { railing: RAIL_STYLES, tree: TREE_STYLES };
const USUAL = {
  path: { width: 4 }, railing: { style: 'bars' }, tree: { size: 14, style: 'round' }, bush: { size: 3 },
};
export const FREE = Object.keys(USUAL);
const isLong = (type) => type === 'path' || type === 'railing';
export const SHORTEST = 1;
// One step is at most this high and this deep.
const RISER = 0.6;
export const TREAD = 1;

const EPS = 1e-9;
const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));
const isInReach = (p) => Math.abs(p?.x) <= LIMITS.reach && Math.abs(p?.z) <= LIMITS.reach;
const inRange = (value, [min, max]) => Number.isFinite(value) && value >= min - EPS && value <= max + EPS;

export const raisedBy = (house) => house.outside?.height ?? RAISED.usual;
export const partsOf = (house) => house.outside?.parts ?? [];

// Whether the sizes and styles of a part are ones that people can choose.
export function validSteps({ width, landing, rail }) {
  return inRange(width, RANGES.steps.width) && inRange(landing, RANGES.steps.landing) && (rail === undefined || RAIL_STYLES.includes(rail));
}
export function validCanopy({ width, depth, style, posts }) {
  return inRange(width, RANGES.canopy.width) && inRange(depth, RANGES.canopy.depth) && CANOPY_STYLES.includes(style) && typeof posts === 'boolean';
}
export function validPart(part) {
  if (!FREE.includes(part.type)) return false;
  if (!(isLong(part.type) ? isInReach(part.a) && isInReach(part.b) && distance(part.a, part.b) >= SHORTEST - 1e-6 : isInReach(part))) return false;
  return Object.entries(RANGES[part.type]).every(([key, range]) => inRange(part[key], range))
    && (!STYLES[part.type] || STYLES[part.type].includes(part.style));
}

function changeOutside(house, changes) {
  const outside = { ...house.outside, ...changes };
  if (outside.parts && !outside.parts.length) delete outside.parts;
  return { ...house, outside };
}

export function setGrass(house, grass) {
  return Boolean(house.outside?.grass) === grass ? house : changeOutside(house, { grass });
}

export function setRaised(house, height) {
  if (!Number.isFinite(height)) return house;
  const next = clamp(height, [RAISED.min, RAISED.max]);
  return next === house.outside?.height ? house : changeOutside(house, { height: next });
}

// The first thing outside brings the grass along. Someone who took it away keeps it away.
const onGrass = (house) => (house.outside?.grass === undefined ? { grass: true } : {});

// Parts on the ground. `at` is a point, or `{ a, b }` for a path or a railing.
export function addPart(house, type, at) {
  const part = { id: `g${house.nextId}`, type, ...at, ...USUAL[type] };
  const parts = partsOf(house);
  if (!validPart(part) || parts.length >= LIMITS.outside) return house;
  return changeOutside({ ...house, nextId: house.nextId + 1 }, { ...onGrass(house), parts: [...parts, part] });
}

export function changePart(house, id, changes) {
  const old = partsOf(house).find((part) => part.id === id);
  if (!old) return house;
  // Only what this kind of part has.
  const next = Object.fromEntries(Object.entries(old).map(([key, value]) => [key, changes[key] ?? value]));
  for (const [key, range] of Object.entries(RANGES[old.type])) if (Number.isFinite(next[key])) next[key] = clamp(next[key], range);
  if (!validPart(next) || JSON.stringify(next) === JSON.stringify(old)) return house;
  return changeOutside(house, { parts: partsOf(house).map((part) => (part === old ? next : part)) });
}

export function removeOutsidePart(house, id) {
  const parts = partsOf(house).filter((part) => part.id !== id);
  return parts.length === partsOf(house).length ? house : changeOutside(house, { parts });
}

// Puts a changed item into one of a floor's lists. These changes never touch the plan.
function changeItem(house, floor, list, id, change) {
  const data = house.floors[floor];
  const old = data?.[list]?.find((item) => item.id === id);
  if (!old) return house;
  const next = change(old);
  if (JSON.stringify(next) === JSON.stringify(old)) return house;
  const floors = house.floors.slice();
  floors[floor] = { ...data, [list]: data[list].map((item) => (item === old ? next : item)) };
  return { ...house, floors };
}

const without = (item, key) => {
  const { [key]: _, ...rest } = item;
  return rest;
};

// Gives a wall or a balcony a railing, or with no style takes it away.
export function setRail(house, floor, list, id, style) {
  if (style && !RAIL_STYLES.includes(style)) return house;
  return changeItem(house, floor, list, id, (item) => (style ? { ...item, rail: style } : without(item, 'rail')));
}

// The outside of an opening: the middle of its outer face, and the ways along and away from
// the wall. Null when there are rooms on both sides.
export function frameOf(data, { wallId, offset }) {
  const wall = data.walls.find(({ id }) => id === wallId);
  const along = unit(wall.a, wall.b);
  const centre = pointOnWall(wall, offset);
  const reach = (data.wallThickness ?? SIZES.wallThickness) / 2;
  const outlines = findOutlines(data.walls);
  const side = [1, -1].find((way) => {
    const p = step(centre, along, 0, way * (reach + 0.2));
    return !outlines.some((loop) => contains(loop, p));
  });
  if (!side) return null;
  const face = step(centre, along, 0, side * reach);
  return { along, out: { x: -along.z * side, z: along.x * side }, face };
}
export const fromFace = ({ face, along, out }, aside, away) => ({
  x: face.x + along.x * aside + out.x * away, z: face.z + along.z * aside + out.z * away,
});

const isWayOut = (opening) => opening.type === 'door' || (isCutout(opening) && opening.type !== 'circle' && opening.sill === 0);
export const takesSteps = (house, floor, opening) => floor === 0 && isWayOut(opening) && frameOf(house.floors[0], opening) !== null;
export const takesCanopy = (house, floor, opening) => frameOf(house.floors[floor], opening) !== null;

function setOnOpening(house, floor, id, key, range, usual, isValid, changes) {
  return changeItem(house, floor, 'openings', id, (opening) => {
    if (changes === null) return without(opening, key);
    const next = { ...usual(opening), ...opening[key], ...changes };
    for (const [name, limits] of Object.entries(range)) if (Number.isFinite(next[name])) next[name] = clamp(next[name], limits);
    if (next.rail === undefined) delete next.rail;
    return isValid(next) ? { ...opening, [key]: next } : opening;
  });
}

// Adds or changes the steps at a door, or with null takes them away.
export function setSteps(house, id, changes) {
  const opening = house.floors[0].openings.find((item) => item.id === id);
  if (!opening || (changes && !takesSteps(house, 0, opening))) return house;
  const next = setOnOpening(house, 0, id, 'steps', RANGES.steps,
    ({ type, width }) => ({ width: (type === 'door' ? SIZES.door.width : width) + 3, landing: 4 }), validSteps, changes);
  if (next === house || !changes) return next;
  const height = house.outside?.height === undefined ? { height: RAISED.withSteps } : {};
  return opening.steps ? next : changeOutside(next, { ...onGrass(house), ...height });
}

// Adds or changes the porch roof over an opening, or with null takes it away.
export function setCanopy(house, floor, id, changes) {
  const opening = house.floors[floor]?.openings.find((item) => item.id === id);
  if (!opening || (changes && !takesCanopy(house, floor, opening))) return house;
  const isDoor = isWayOut(opening);
  return setOnOpening(house, floor, id, 'canopy', RANGES.canopy,
    (item) => ({ width: sizeOf(item).width + (isDoor ? 3 : 1), depth: isDoor ? 4 : 2, style: 'gable', posts: isDoor && floor === 0 }), validCanopy, changes);
}

// All steps that show, with the number of risers and how far they reach from the wall.
export function stepsOf(house) {
  const data = house.floors[0];
  const drop = raisedBy(house);
  return data.openings.filter(({ steps }) => steps).flatMap((opening) => {
    const frame = isWayOut(opening) ? frameOf(data, opening) : null;
    if (!frame) return [];
    const risers = Math.max(1, Math.ceil(drop / RISER - EPS));
    return [{ id: opening.id, wallId: opening.wallId, frame, drop, risers, ...opening.steps, reach: opening.steps.landing + (risers - 1) * TREAD }];
  });
}

export function canopiesOf(house) {
  return house.floors.flatMap((data, floor) => data.openings.filter(({ canopy }) => canopy).flatMap((opening) => {
    const frame = frameOf(data, opening);
    if (!frame) return [];
    const { sill, height } = sizeOf(opening);
    const { canopy } = opening;
    const posts = canopy.posts && floor === 0
      ? [-1, 1].map((side) => fromFace(frame, side * (canopy.width / 2 - 0.3), canopy.depth - 0.3)) : [];
    return [{ id: opening.id, wallId: opening.wallId, floor, frame, above: sill + height + 0.4, ...canopy, posts }];
  }));
}

// How far along and away from the wall a point is.
const within = ({ frame: { face, along, out }, width, reach }, { x, z }) => {
  const [dx, dz] = [x - face.x, z - face.z];
  const away = dx * out.x + dz * out.z;
  return Math.abs(dx * along.x + dz * along.z) <= width / 2 + EPS && away >= -0.3 && away <= reach + EPS ? away : null;
};

// The height of the ground or the steps at a point outside. Steps count as a slope, for
// walking, or with `isStepped` as they are.
export function createTerrain(house) {
  const drop = raisedBy(house);
  const flights = stepsOf(house);
  return (p, isStepped = false) => {
    let y = -drop;
    for (const flight of flights) {
      const away = within(flight, p);
      if (away === null) continue;
      const down = Math.max(0, away - flight.landing) / TREAD;
      y = Math.max(y, (-drop * (isStepped ? Math.ceil(down - EPS) : down)) / flight.risers);
    }
    return y + 0; // turns -0 into 0
  };
}

// Whether a point is under the ground floor of the house.
export function createIndoors(house) {
  const loops = outerArea(house.floors[0].walls, house.floors[0].wallThickness)
    .map((polygon) => polygon.map((ring) => ring.map(([x, z]) => ({ x, z }))));
  return (p) => loops.some(([outer, ...holes]) => contains(outer, p) && !holes.some((hole) => contains(hole, p)));
}

// The railings beside steps, as runs from [point, height] to [point, height].
export function stepRails({ frame, width, landing, reach, drop, risers }) {
  return [-1, 1].flatMap((side) => {
    const at = (away, y) => ({ ...fromFace(frame, side * (width / 2 - 0.15), away), y });
    const runs = [[at(0.1, 0), at(landing - 0.15, 0)]];
    if (risers > 1) runs.push([at(landing - 0.15, 0), at(reach - 0.15, (-drop * (risers - 1)) / risers)]);
    return runs;
  });
}

// A free railing follows what it stands on at its ends.
export function railingRun({ a, b }, terrain, isIndoors) {
  const on = (p) => ({ ...p, y: isIndoors(p) ? 0 : terrain(p) });
  return [on(a), on(b)];
}
