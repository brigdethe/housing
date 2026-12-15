import { SIZES, createHouse, distance, unit, step } from '../src/house.js';
import { nearestOnLine } from '../src/walls.js';

// Draws with the real tools and a pointer that isn't exact, and finds gaps that can't be seen.

export const p = (x, z) => ({ x, z });
const THICK = SIZES.wallThickness;

// Pixels per foot of an empty canvas in a window of 1280 x 800 and of 1920 x 1080.
export const SCALES = { '1280 x 800': 20.8, '1920 x 1080': 30.8 };
// The same in a window of 820 x 1180, where people draw with a finger.
export const TABLET_SCALE = 16.9;

// Numbers from 0 to 1 that are the same in every run.
export function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// How far a pointer lands from where it was aimed, in pixels: usually by `error` each way.
export function missBy(random, error) {
  const [far, turn] = [Math.sqrt(-2 * Math.log(1 - random())) * error, random() * 2 * Math.PI];
  return { dx: far * Math.cos(turn), dy: far * Math.sin(turn) };
}

// The tools on a flat canvas. `createTools` can come from an older version.
export function drawer(createTools, { house = createHouse(), floor = 0, scale = 20, tool = 'wall', pointerType = 'mouse' } = {}) {
  const state = { house, floor, tool, selection: null };
  const seen = { commits: 0, preview: null };
  const tools = createTools({
    view: { lift: 0, pixelsPerFoot: scale, screenToPlan: (x, y) => p(x / scale, y / scale), animateLift() {} },
    state,
    commit(next) { if (next !== state.house) { state.house = next; seen.commits += 1; } },
    showPreview: (preview) => { seen.preview = preview; },
    showSelection() {},
  });
  // A pointer lands on whole pixels.
  const event = ({ x, z }, { dx = 0, dy = 0 } = {}, more = {}) => ({
    pointerId: 1, pointerType, isPrimary: true, button: 0, buttons: 1,
    clientX: Math.round(x * scale + dx), clientY: Math.round(z * scale + dy), ...more,
  });
  return {
    state, seen, tools, event,
    walls: () => state.house.floors[state.floor].walls,
    // Drags from one plan point to another, each missed by some pixels. Returns the last preview.
    drag(from, to, missFrom, missTo) {
      tools.pointerDown(event(from, missFrom));
      tools.pointerMove(event(to, missTo));
      const { preview } = seen;
      tools.pointerUp(event(to, missTo, { buttons: 0 }));
      return preview;
    },
  };
}

// The corners a wall covers on the plan. It runs on by half its thickness at both ends.
function bodyOf([a, b]) {
  const along = unit(a, b);
  return [[a, -1, -1], [b, 1, -1], [b, 1, 1], [a, -1, 1]].map(([end, ahead, aside]) =>
    step(end, along, (ahead * THICK) / 2, (aside * THICK) / 2));
}

// Whether two walls touch or overlap as they are drawn.
export function looksJoined(line, other) {
  const bodies = [bodyOf(line), bodyOf(other)];
  return [line, other].every(([a, b]) => {
    const along = unit(a, b);
    return [along, { x: -along.z, z: along.x }].every(({ x, z }) => {
      const [one, two] = bodies.map((body) => body.map((corner) => corner.x * x + corner.z * z));
      return Math.min(...one) <= Math.max(...two) + 1e-6 && Math.min(...two) <= Math.max(...one) + 1e-6;
    });
  });
}

// The loose wall ends that look joined to another wall but aren't, with that wall. An end
// whose own wall is joined to the other one further back has no gap to hide, and neither does a
// stub of less than 1 ft.
export function hiddenGaps(walls) {
  const isOn = (point, { a, b }) => nearestOnLine(point, a, b).gap < 0.01;
  return walls.flatMap((wall) => [[wall.a, wall.b], [wall.b, wall.a]].flatMap(([end, far]) => {
    const others = walls.filter((other) => other !== wall);
    if (others.some((other) => isOn(end, other)) || distance(end, far) < 1) return [];
    return others
      .filter((other) => nearestOnLine(end, other.a, other.b).gap <= THICK + 1e-6)
      .filter((other) => !isOn(far, other))
      .map((other) => ({ end, wall, other }));
  }));
}

// How many of `count` houses, drawn as four walls by someone who misses by `error` pixels,
// are closed, and how many only look it. Whatever is drawn already is aimed at where it shows.
export function drawHouses({ createTools, findRooms }, { count, error, scale, pointerType, seed = 1 }) {
  const random = randomFrom(seed);
  const between = (low, high) => low + Math.floor(random() * (high - low + 1));
  let [closed, onlyLooks] = [0, 0];
  for (let i = 0; i < count; i += 1) {
    const [left, top, width, depth] = [between(-18, -8), between(-12, -6), between(10, 26), between(8, 18)];
    const corners = [p(left, top), p(left + width, top), p(left + width, top + depth), p(left, top + depth)];
    const run = drawer(createTools, { scale, pointerType });
    const lines = [];
    for (const k of [0, 1, 2, 3]) {
      const from = lines[k - 1]?.[1] ?? corners[k];
      const to = k === 3 ? lines[0]?.[0] : corners[k + 1];
      lines.push(run.drag(from, to ?? corners[0], missBy(random, error), missBy(random, error)).walls[0]);
    }
    const isClosed = findRooms(run.walls()).some(({ area }) => area > (width * depth) / 2);
    if (isClosed) closed += 1;
    else if (lines.every((line, k) => line && looksJoined(line, lines[(k + 1) % 4] ?? line))) onlyLooks += 1;
  }
  return { closed, onlyLooks };
}
