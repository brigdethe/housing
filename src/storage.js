import { findOpeningSlot, wallLength } from './house.js';

// House files and autosave. A file may come from anywhere, so parseHouse
// trusts nothing: it checks every field and builds the house from fresh plain
// objects holding only the fields it knows.

const KEY = 'house-builder:current';
const MESSAGE = "This file isn't a house this page can open.";
const MAX_TEXT = 5 * 1024 * 1024;
const MAX_COORDINATE = 1000;
const MAX_WALLS = 2000;
const MAX_OPENINGS = 2000;
const MAX_STAIRS = 200;
const MAX_ID_LENGTH = 40;
const SHORTEST_WALL = 0.01;
const SLOT_TOLERANCE = 1e-6;
const FLOORS = 2;
const ROOFS = ['none', 'flat', 'gable', 'hip'];
const OPENING_TYPES = ['door', 'window'];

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
  check(typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE);
  return value + 0; // turns -0 into 0
};
const point = (value) => ({ x: coordinate(field(value, 'x')), z: coordinate(field(value, 'z')) });

export function serializeHouse(house) {
  return JSON.stringify(house);
}

export function parseHouse(text) {
  check(typeof text === 'string' && text.length <= MAX_TEXT);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    refuse();
  }
  check(field(data, 'version') === 1);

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
  const floorList = listOf(field(data, 'floors'), FLOORS);
  check(floorList.length === FLOORS);

  const floors = floorList.map((floorData) => {
    const walls = listOf(field(floorData, 'walls'), MAX_WALLS).map((wall) => {
      const read = { id: readId(field(wall, 'id')), a: point(field(wall, 'a')), b: point(field(wall, 'b')) };
      check(wallLength(read) >= SHORTEST_WALL);
      return read;
    });
    const wallsById = new Map(walls.map((wall) => [wall.id, wall]));

    const openings = listOf(field(floorData, 'openings'), MAX_OPENINGS).map((opening) => {
      const type = field(opening, 'type');
      const offset = field(opening, 'offset');
      const flip = field(opening, 'flip');
      const wallId = field(opening, 'wallId');
      check(OPENING_TYPES.includes(type) && typeof flip === 'boolean');
      check(typeof offset === 'number' && Number.isFinite(offset));
      check(typeof wallId === 'string' && wallsById.has(wallId));
      return { id: readId(field(opening, 'id')), wallId, type, offset: offset + 0, flip };
    });
    checkOpeningPlaces(wallsById, openings);
    return { walls, openings };
  });

  const stairs = listOf(field(data, 'stairs'), MAX_STAIRS).map((item) => {
    const turn = field(item, 'turn');
    check(Number.isInteger(turn) && turn >= 0 && turn <= 3);
    return { id: readId(field(item, 'id')), x: coordinate(field(item, 'x')), z: coordinate(field(item, 'z')), turn: turn + 0 };
  });

  const nextId = field(data, 'nextId');
  check(Number.isSafeInteger(nextId) && nextId > 0);
  return { version: 1, nextId: Math.max(nextId, highest + 1), roof, floors, stairs };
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
      const slot = findOpeningSlot({ walls: [wall], openings: before }, wallId, opening.type, opening.offset);
      check(slot !== null && Math.abs(slot - opening.offset) <= SLOT_TOLERANCE);
    });
  }
}

export function createAutosave(storage) {
  return {
    load() {
      try {
        const text = storage.getItem(KEY);
        if (text === null || text === undefined) return { house: null, problem: false };
        return { house: parseHouse(text), problem: false };
      } catch {
        return { house: null, problem: true };
      }
    },
    save(house) {
      try {
        storage.setItem(KEY, serializeHouse(house));
        return true;
      } catch {
        return false;
      }
    },
  };
}
