import { validMaterial } from './materials.js';
import { roofSections, validRoofChoice } from './model/roof.js';
import { FLOOR_LIMITS, LINTEL, SIZES, SMALLEST_CUTOUT, WALL_HEIGHTS, isCutout, validSize, LIMITS, findOpeningSlot } from './house.js';
import { FREE, RAIL_STYLES, RAISED, RANGES, validCanopy, validPart, validSteps } from './outside.js';
import { roomKey, spaces } from './spaces.js';
import { isConnected } from './walls.js';

// House files and autosave. A file may come from anywhere, so parseHouse
// trusts nothing: it checks every field and builds the house from fresh plain
// objects holding only the fields it knows.

const KEY = 'house-builder:current';
const MESSAGE = "This file isn't a house this page can open.";
// The longest house file, in characters.
export const MAX_TEXT = 5 * 1024 * 1024;
const MAX_ID_LENGTH = 40;
const SLOT_TOLERANCE = 1e-6;
const ROOFS = ['none', 'flat', 'gable', 'hip'];
const OPENING_TYPES = ['door', 'window'];
// Sizes are added and halved, so a hole may be off by a rounding.
const SIZE_SLACK = 1e-6;

export class HouseFileError extends Error {
  constructor() {
    super(MESSAGE);
    this.name = 'HouseFileError';
  }
}

const refuse = () => { throw new HouseFileError(); };
const check = (ok) => { if (!ok) refuse(); };

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
// Reads own fields only, so nothing is picked up from a prototype.
const field = (record, name) => {
  check(isRecord(record));
  return Object.hasOwn(record, name) ? record[name] : undefined;
};
const listOf = (value, max) => {
  check(Array.isArray(value) && value.length <= max);
  return value;
};
const coordinate = (value) => {
  check(typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= LIMITS.reach);
  return value + 0; // turns -0 into 0
};
const point = (value) => ({ x: coordinate(field(value, 'x')), z: coordinate(field(value, 'z')) });

export function serializeHouse(house) {
  return JSON.stringify(house);
}

export function fitsFile(house) {
  return Number.isSafeInteger(house.nextId) && new TextEncoder().encode(serializeHouse(house)).length <= MAX_TEXT;
}

export function parseHouse(text) {
  check(typeof text === 'string' && text.length <= MAX_TEXT);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    refuse();
  }
  const version = field(data, 'version');
  check(version === 1 || version === 2);

  const ids = new Set();
  let highest = 0;
  const readId = (value) => {
    check(typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH && !ids.has(value));
    ids.add(value);
    const used = /^[a-z]+(\d+)$/i.exec(value);
    if (used) {
      const number = Number(used[1]);
      check(number < Number.MAX_SAFE_INTEGER);
      highest = Math.max(highest, number);
    }
    return value;
  };

  const roof = field(data, 'roof');
  check(ROOFS.includes(roof));
  const floorList = field(data, 'floors');
  check(Array.isArray(floorList) && floorList.length > 0 && (version === 2 || floorList.length === 2));

  const floors = floorList.map((floorData) => {
    const walls = listOf(field(floorData, 'walls'), LIMITS.walls)
      .map((wall) => ({ id: readId(field(wall, 'id')), a: point(field(wall, 'a')), b: point(field(wall, 'b')) }));
    if (version === 2) walls.forEach((wall, i) => {
      const bearing = field(floorData.walls[i], 'bearing');
      check(bearing === undefined || typeof bearing === 'boolean');
      if (bearing !== undefined) wall.bearing = bearing;
      const height = field(floorData.walls[i], 'height');
      check(height === undefined || (Number.isFinite(height) && height >= WALL_HEIGHTS.min && height <= WALL_HEIGHTS.max));
      if (height !== undefined) wall.height = height;
      Object.assign(wall, railOf(floorData.walls[i]));
    });
    check(isConnected(walls));
    const wallsById = new Map(walls.map((wall) => [wall.id, wall]));

    const openings = listOf(field(floorData, 'openings'), LIMITS.openings).map((opening) => {
      const type = field(opening, 'type');
      const offset = field(opening, 'offset');
      const flip = field(opening, 'flip');
      const wallId = field(opening, 'wallId');
      const isHole = version === 2 && typeof type === 'string' && isCutout({ type });
      check((isHole || OPENING_TYPES.includes(type)) && typeof flip === 'boolean');
      check(typeof offset === 'number' && Number.isFinite(offset));
      check(typeof wallId === 'string' && wallsById.has(wallId));
      const mirrored = version === 2 ? field(opening, 'mirrored') : undefined;
      check(mirrored === undefined || (type === 'door' && typeof mirrored === 'boolean'));
      return { id: readId(field(opening, 'id')), wallId, type, offset: offset + 0, flip,
        ...(isHole && holeSize(type, opening)), ...(mirrored !== undefined && { mirrored }),
        ...(version === 2 && addedTo(opening)) };
    });
    checkOpeningPlaces(wallsById, openings);
    const floor = { walls, openings };
    if (version === 2) for (const key of Object.keys(FLOOR_LIMITS)) {
      const value = field(floorData, key);
      if (value === undefined) continue;
      check(validSize(key, value));
      floor[key] = value;
    }
    const cap = (floor.wallHeight ?? SIZES.wallHeight) - LINTEL + SIZE_SLACK;
    check(openings.every((opening) => !isCutout(opening) || opening.sill + opening.height <= cap));
    if (version === 2 && field(floorData, 'columns') !== undefined) {
      floor.columns = listOf(floorData.columns, LIMITS.columns).map((p) => ({ id: readId(field(p, 'id')), ...point(p) }));
    }
    if (version === 2 && field(floorData, 'balconies') !== undefined) {
      floor.balconies = listOf(floorData.balconies, LIMITS.balconies).map((item) => {
        const a = point(field(item, 'a'));
        const b = point(field(item, 'b'));
        check(b.x - a.x >= 1 - 1e-9 && b.z - a.z >= 1 - 1e-9);
        return { id: readId(field(item, 'id')), a, b, ...railOf(item) };
      });
    }
    const names = field(floorData, 'roomNames');
    if (version === 2 && names !== undefined) {
      const available = new Set(spaces(floor).map(({ id }) => id));
      const roomNames = listOf(names, available.size).map((entry) => {
        const wallIds = listOf(field(entry, 'wallIds'), walls.length);
        check(wallIds.every((id) => wallsById.has(id)) && available.delete(roomKey(wallIds)));
        const name = field(entry, 'name');
        check(typeof name === 'string' && name.length <= 60 && name.trim() === name && name.length);
        return { wallIds: [...wallIds], name };
      });
      return { ...floor, roomNames };
    }
    return floor;
  });

  const stairs = listOf(field(data, 'stairs'), LIMITS.stairs).map((item) => {
    const turn = field(item, 'turn');
    check(Number.isInteger(turn) && turn >= 0 && turn <= 3);
    const floor = version === 1 ? 0 : field(item, 'floor');
    check(Number.isInteger(floor) && floor >= 0 && floor + 1 < floors.length);
    return { id: readId(field(item, 'id')), floor, x: coordinate(field(item, 'x')), z: coordinate(field(item, 'z')), turn: turn + 0 };
  });

  const outside = version === 2 ? outsideOf(field(data, 'outside'), readId) : undefined;

  const nextId = field(data, 'nextId');
  check(Number.isSafeInteger(nextId) && nextId > 0);
  const house = { version: 2, nextId: Math.max(nextId, highest + 1), roof, floors, stairs, ...(outside && { outside }) };
  if (version === 2 && field(data, 'materials') !== undefined) {
    check(isRecord(data.materials));
    for (const [part, item] of Object.entries(data.materials)) {
      check(isRecord(item) && validMaterial(part, item));
      house.materials ??= {};
      house.materials[part] = { finish: item.finish, color: item.color };
    }
  }
  if (version === 2 && field(data, 'roofSections') !== undefined) {
    let sections;
    try {
      sections = new Map(roofSections(house).map((section) => [section.key, section]));
    } catch {
      refuse();
    }
    const entries = listOf(data.roofSections, sections.size).map((entry) => {
      const key = field(entry, 'key');
      const style = field(entry, 'style');
      const pitch = field(entry, 'pitch');
      check(sections.has(key) && validRoofChoice(sections.get(key), style, pitch));
      sections.delete(key);
      return pitch === undefined ? { key, style } : { key, style, pitch };
    });
    if (entries.length) house.roofSections = entries;
  }
  check(fitsFile(house));
  return house;
}

const railOf = (item) => {
  const rail = field(item, 'rail');
  check(rail === undefined || RAIL_STYLES.includes(rail));
  return rail === undefined ? {} : { rail };
};
// Only these fields of a record, without the ones it doesn't have.
const only = (record, names) =>
  Object.fromEntries(names.map((name) => [name, field(record, name)]).filter(([, value]) => value !== undefined));

// The steps and the porch roof of an opening.
function addedTo(opening) {
  const added = {};
  for (const [key, names, isValid] of [
    ['steps', ['width', 'landing', 'rail'], validSteps], ['canopy', ['width', 'depth', 'style', 'posts'], validCanopy],
  ]) {
    const value = field(opening, key);
    if (value === undefined) continue;
    added[key] = only(value, names);
    check(isValid(added[key]));
  }
  return added;
}

function outsideOf(value, readId) {
  if (value === undefined) return undefined;
  check(isRecord(value));
  const outside = only(value, ['height', 'grass']);
  const { height, grass } = outside;
  check(height === undefined || (Number.isFinite(height) && height >= RAISED.min && height <= RAISED.max));
  check(grass === undefined || typeof grass === 'boolean');
  if (field(value, 'parts') !== undefined) {
    outside.parts = listOf(value.parts, LIMITS.outside).map((item) => {
      const type = field(item, 'type');
      check(FREE.includes(type));
      const place = RANGES[type].size ? point(item) : { a: point(field(item, 'a')), b: point(field(item, 'b')) };
      const hasStyle = type === 'railing' || type === 'tree';
      const names = [...Object.keys(RANGES[type]), ...(hasStyle ? ['style'] : [])];
      const part = { id: readId(field(item, 'id')), type, ...place, ...only(item, names) };
      check(validPart(part));
      return part;
    });
  }
  return outside;
}

function holeSize(type, opening) {
  const [width, height, sill] = ['width', 'height', 'sill'].map((key) => field(opening, key));
  check([width, height, sill].every(Number.isFinite) && sill >= 0);
  check(Math.min(width, height) >= SMALLEST_CUTOUT - SIZE_SLACK && (type !== 'circle' || width === height));
  return { width, height, sill: sill + 0 };
}

// Every opening must sit where findOpeningSlot would allow it. Openings are
// grouped by wall and taken in order along it. An opening can only run into
// the one just before it, so each is judged against that one alone, which
// keeps the cost linear however many openings a floor holds.
function checkOpeningPlaces(wallsById, openings) {
  const byWall = new Map();
  for (const opening of openings) {
    if (!byWall.has(opening.wallId)) byWall.set(opening.wallId, []);
    byWall.get(opening.wallId).push(opening);
  }
  for (const [wallId, group] of byWall) {
    const wall = wallsById.get(wallId);
    group.sort((p, q) => p.offset - q.offset).forEach((opening, i) => {
      const before = i === 0 ? [] : [group[i - 1]];
      const slot = findOpeningSlot({ walls: [wall], openings: before }, wallId, opening, opening.offset);
      check(slot !== null && Math.abs(slot - opening.offset) <= SLOT_TOLERANCE);
    });
  }
}

// Keeps the current house in the browser's storage, which the same page in other tabs shares.
export function createAutosave(storage) {
  // The stored text this tab read or wrote last. Any other text is from another tab.
  let known = null;
  let isBlocked = false;
  return {
    // Whether the storage couldn't even be read. Then `load` reports a problem, but no house
    // was damaged.
    get isBlocked() {
      return isBlocked;
    },
    load() {
      let text;
      try {
        text = storage.getItem(KEY);
      } catch {
        isBlocked = true;
        return { house: null, problem: true };
      }
      known = text;
      try {
        if (text === null || text === undefined) return { house: null, problem: false };
        return { house: parseHouse(text), problem: false };
      } catch {
        return { house: null, problem: true };
      }
    },
    save(house) {
      try {
        const text = serializeHouse(house);
        storage.setItem(KEY, text);
        known = text;
        return true;
      } catch {
        return false;
      }
    },
    // The house another tab saved since this one last looked, or null. It looks at the storage
    // itself, because news of several saves can arrive late.
    readNewer() {
      try {
        const text = storage.getItem(KEY);
        if (text === null || text === known) return null;
        known = text;
        return parseHouse(text);
      } catch {
        return null;
      }
    },
  };
}
