import { changeCutout } from '../src/cutouts.js';
import { addBalcony, addColumn } from '../src/edits.js';
import { collisions, incomplete, unfinishedStairs } from '../src/geometry.js';
import { setWallHeights } from '../src/heights.js';
import { CUTOUTS, SIZES, createHouse, doorSwing, findOpeningSlot, pointOnWall, sizeOf, stairFootprint, step, unit, wallLength } from '../src/house.js';
import { buildHouse, disposeModel } from '../src/model/building.js';
import { roofSections, setRoofSection } from '../src/model/roof.js';
import { addPart, canopiesOf, changePart, createIndoors, fromFace, partsOf, setCanopy, setGrass, setRail, setRaised, setSteps, stepsOf } from '../src/outside.js';
import { inside, roomKey, spaces } from '../src/spaces.js';
import { stairMetrics } from '../src/stairs.js';
import { parseHouse, serializeHouse } from '../src/storage.js';
import { balconyEdges, checkSupport } from '../src/support.js';
import { createWalk } from '../src/walk.js';
import { isStraight, nearestOnLine } from '../src/walls.js';

// Writes house templates from a short description of their rooms. It uses the same edits as the
// app, and `finish` refuses a house that someone couldn't open, build or walk through.
// Everything is in feet. x runs to the right, z runs towards the front, floors count from 0.

const p = (x, z) => ({ x, z });
const need = (ok, message) => { if (!ok) throw new Error(message); };
const SIDES = { back: [1, 'z1'], front: [1, 'z2'], left: [0, 'x1'], right: [0, 'x2'] };
const finish = (text) => {
  const [name, color] = text.split(' ');
  return { finish: name, color };
};
const swingBox = (wall, door) => {
  const { hinge, latch, open } = doorSwing(wall, door);
  const [xs, zs] = [[hinge.x, latch.x, open.x], [hinge.z, latch.z, open.z]];
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), open];
};
const touch = (a, b) => a[0] < b[2] - 0.01 && a[2] > b[0] + 0.01 && a[1] < b[3] - 0.01 && a[3] > b[1] + 0.01;

export class Plan {
  // wall, top and trim are 'finish #rrggbb' with plaster, brick, oak, slate, metal or concrete.
  constructor({ name, description, beds, baths, roof = 'flat', pitch = 6, raised = 2, wall, top, trim }) {
    this.about = { name, description, beds, baths };
    this.pitch = pitch;
    this.house = { ...createHouse(), floors: [], roof, materials: { wall: finish(wall), roof: finish(top), trim: finish(trim) } };
    this.house = setGrass(setRaised(this.house, raised), true);
    this.rooms = [];
    this.edges = [];
    this.open = new Set(); // 'floor:room' of patios and other outdoor rooms
    this.roofChoices = [];
    this.warnings = [];
  }

  id(letter) {
    const id = `${letter}${this.house.nextId}`;
    this.house = { ...this.house, nextId: this.house.nextId + 1 };
    return id;
  }

  // Adds the next floor up. rooms: { Kitchen: [x1, z1, x2, z2] }. Rooms share walls where they
  // touch and may not overlap. Returns the floor's number.
  floor({ height = 9, thickness, rooms }) {
    const floor = this.house.floors.length;
    const runs = new Map();
    const list = Object.entries(rooms).map(([name, [x1, z1, x2, z2]]) => ({ name, x1, z1, x2, z2 }));
    const line = (upright, at, from, to, room, side) => {
      const key = `${upright}|${at}`;
      if (!runs.has(key)) runs.set(key, []);
      runs.get(key).push({ from, to, room, side });
    };
    for (const { name, x1, z1, x2, z2 } of list) {
      need(x2 > x1 && z2 > z1, `${name}: give [x1, z1, x2, z2] with the smaller numbers first.`);
      line(0, z1, x1, x2, name, 1);
      line(0, z2, x1, x2, name, -1);
      line(1, x1, z1, z2, name, 1);
      line(1, x2, z1, z2, name, -1);
    }
    const walls = [];
    for (const [key, sides] of runs) {
      const [upright, at] = key.split('|').map(Number);
      const cuts = [...new Set(sides.flatMap(({ from, to }) => [from, to]))].sort((a, b) => a - b);
      for (let i = 1; i < cuts.length; i++) {
        const [a, b] = [cuts[i - 1], cuts[i]];
        const here = sides.filter(({ from, to }) => from <= a && to >= b);
        if (!here.length) continue;
        need(here.length < 3 && new Set(here.map(({ side }) => side)).size === here.length,
          `Floor ${floor}: ${here.map(({ room }) => room).join(' and ')} overlap at ${upright ? 'x' : 'z'}=${at}, ${a} to ${b}.`);
        walls.push({ id: this.id('w'), a: upright ? p(at, a) : p(a, at), b: upright ? p(at, b) : p(b, at), rooms: here.map(({ room }) => room) });
      }
    }
    const data = { walls: walls.map(({ rooms: _, ...wall }) => wall), openings: [], wallHeight: height, ...(thickness && { wallThickness: thickness }) };
    const found = spaces(data);
    need(found.length === list.length, `Floor ${floor}: the walls make ${found.length} rooms, not ${list.length}. Rooms overlap, or leave a closed gap between them.`);
    data.roomNames = list.map(({ name, x1, z1, x2, z2 }) => {
      const room = found.find((space) => inside(space, p((x1 + x2) / 2, (z1 + z2) / 2)));
      need(room && Math.abs(room.area - (x2 - x1) * (z2 - z1)) < 0.01, `Floor ${floor}: ${name} overlaps another room.`);
      return { wallIds: room.wallIds, name };
    });
    this.rooms.push({ list, walls });
    this.house = { ...this.house, floors: [...this.house.floors, data] };
    return floor;
  }

  room(floor, name) {
    const room = this.rooms[floor]?.list.find((item) => item.name === name);
    need(room, `Floor ${floor} has no room ${name}.`);
    return room;
  }

  // The wall through a point.
  wallAt(floor, x, z) {
    const wall = this.rooms[floor].walls.find(({ a, b }) => isStraight(p(x, z), a, b));
    need(wall, `Floor ${floor}: no wall at ${x}, ${z}.`);
    return wall;
  }

  // Adds an opening centred on a point of a wall: 'door' (3x7), 'window' (4x4, sill 3), or a hole
  // 'arch', 'rectangle' or 'circle' with { width, height, sill }. Outside ones also take
  // { steps: { width, landing, rail }, canopy: { width, depth, style, posts } }. Returns its id.
  opening(floor, type, x, z, { width, height, sill, steps, canopy } = {}) {
    const wall = this.wallAt(floor, x, z);
    const data = this.house.floors[floor];
    const where = `Floor ${floor}, ${type} at ${x}, ${z}`;
    const hole = CUTOUTS[type];
    if (!hole) need(width === undefined && height === undefined && sill === undefined, `${where}: doors and windows have one size. Use a hole for another.`);
    const size = hole ? { ...hole, ...Object.fromEntries(Object.entries({ width, height, sill }).filter(([, v]) => v !== undefined)) } : {};
    if (type === 'circle') size.height = size.width;
    const { a } = wall;
    const offset = Math.hypot(x - a.x, z - a.z);
    const item = { type, wallId: wall.id, offset, flip: false, ...size };
    const slot = findOpeningSlot(data, wall.id, item, offset);
    need(slot !== null && Math.abs(slot - offset) < 0.01, `${where}: no room there. The wall runs ${wall.a.x},${wall.a.z} to ${wall.b.x},${wall.b.z}; nearest free offset ${slot}, wanted ${offset}.`);
    const { height: tall, sill: low } = sizeOf(item);
    need(tall + low + (hole ? 0.5 : 0) <= data.wallHeight, `${where}: too high for a ${data.wallHeight} ft wall.`);
    const id = this.id('o');
    const floors = this.house.floors.slice();
    floors[floor] = { ...data, openings: [...data.openings, { id, ...item }] };
    this.house = { ...this.house, floors };
    if (type !== 'window' && type !== 'circle' && low === 0) {
      const ends = wall.rooms.map((name) => `${floor}:${name}`);
      this.edges.push(ends.length === 2 ? ends : [...ends, steps ? 'outside' : 'air']);
    }
    if (steps) {
      const before = this.house;
      this.house = setSteps(this.house, id, steps);
      need(this.house !== before && wall.rooms.length === 1, `${where}: steps need a way out of Floor 0 and valid sizes (width 2-40, landing 2-12).`);
    }
    if (canopy) {
      const before = this.house;
      this.house = setCanopy(this.house, floor, id, canopy);
      need(this.house !== before && wall.rooms.length === 1, `${where}: a canopy needs an outside wall and valid sizes (width 2-40, depth 1-12).`);
    }
    return id;
  }

  // A door or hole between two rooms. `at` is the x or z along their shared wall.
  link(floor, one, two, at, type = 'door', size) {
    const shared = this.rooms[floor].walls.filter(({ rooms }) => rooms.includes(one) && rooms.includes(two));
    need(shared.length, `Floor ${floor}: ${one} and ${two} share no wall.`);
    const wall = shared.find(({ a, b }) => (a.x === b.x ? at > a.z && at < b.z : at > a.x && at < b.x));
    need(wall, `Floor ${floor}: ${one} and ${two} share ${shared.map(({ a, b }) => `${a.x},${a.z} to ${b.x},${b.z}`).join('; ')}, not ${at}.`);
    return wall.a.x === wall.b.x ? this.opening(floor, type, wall.a.x, at, size) : this.opening(floor, type, at, wall.a.z, size);
  }

  // Spreads `count` openings evenly over the outside of one side of a room: 'front', 'back',
  // 'left' or 'right'. Leaves out those that don't fit beside what is there, with a warning.
  windows(floor, name, side, count, { type = 'window', ...options } = {}) {
    const room = this.room(floor, name);
    const [flat, key] = SIDES[side];
    const [from, to] = flat ? [room.x1, room.x2] : [room.z1, room.z2];
    return Array.from({ length: count }, (_, i) => {
      const at = Math.round((from + ((i + 0.5) * (to - from)) / count) * 2) / 2;
      const [x, z] = flat ? [at, room[key]] : [room[key], at];
      try {
        need(this.wallAt(floor, x, z).rooms.length === 1, `Floor ${floor}, ${name} ${side}: ${x}, ${z} is an inside wall.`);
        return this.opening(floor, type, x, z, options);
      } catch (error) {
        this.warnings.push(`Left out: ${error.message}`);
        return null;
      }
    }).filter(Boolean);
  }

  // Makes a room an outdoor one: its outside walls drop to `height` with a railing on top. The
  // flat roof stays over it. Walls that hold up a floor above stay full, and at least two walls
  // that aren't in one line must stay full under the same roof. `columns` stand inside the
  // corners of the low walls, and along them at most `every` feet apart.
  patio(floor, name, { height = 2.5, rail = 'posts', sides = Object.keys(SIDES), columns = true, every = 12 } = {}) {
    const room = this.room(floor, name);
    this.open.add(`${floor}:${name}`);
    const low = this.rooms[floor].walls.filter((wall) => wall.rooms.length === 1 && wall.rooms[0] === name
      && sides.some((side) => { const [flat, key] = SIDES[side]; return flat ? wall.a.z === wall.b.z && wall.a.z === room[key] : wall.a.x === wall.b.x && wall.a.x === room[key]; }));
    need(low.length, `${name} has no outside wall on those sides.`);
    this.house = setWallHeights(this.house, floor, low.map(({ id }) => id), height);
    for (const { id, a, b } of low) {
      const now = this.house.floors[floor].walls.find((wall) => wall.id === id);
      if (now.height !== height) this.warnings.push(`${name}: the wall ${a.x},${a.z} to ${b.x},${b.z} stays ${now.height ?? 'full'} because of what it holds.`);
      if (rail) this.house = setRail(this.house, floor, 'walls', id, rail);
    }
    if (!columns) return;
    const inset = 1;
    const spots = new Map();
    for (const { a, b } of low) {
      const long = wallLength({ a, b });
      const parts = Math.max(1, Math.ceil(long / every));
      for (let i = 0; i <= parts; i++) {
        const at = pointOnWall({ a, b }, (long * i) / parts);
        const spot = p(Math.min(room.x2 - inset, Math.max(room.x1 + inset, at.x)), Math.min(room.z2 - inset, Math.max(room.z1 + inset, at.z)));
        spots.set(`${spot.x},${spot.z}`, spot);
      }
    }
    for (const { x, z } of spots.values()) this.column(floor, x, z);
  }

  column(floor, x, z) { this.house = addColumn(this.house, floor, p(x, z), true); }

  // A flight going up from `floor`, centred on a point, 3 wide and 12.5 long. turn 0 climbs
  // towards the back, 1 to the right, 2 to the front and 3 to the left.
  stairs(floor, x, z, turn = 0) { this.house = { ...this.house, stairs: [...this.house.stairs, { id: this.id('s'), floor, x, z, turn }] }; }

  // A deck upstairs from one corner to the other, with one whole side on an outside wall. It
  // must lie over the floor below, or at most 3 ft past a load-bearing wall of it.
  balcony(floor, x1, z1, x2, z2, rail = 'bars') {
    this.house = addBalcony(this.house, floor, p(x1, z1), p(x2, z2));
    this.house = setRail(this.house, floor, 'balconies', this.house.floors[floor].balconies.at(-1).id, rail);
  }

  // Marks the wall through a point as load-bearing, so the floor above may reach 3 ft past it.
  bearing(floor, x, z) {
    const { id } = this.wallAt(floor, x, z);
    const floors = this.house.floors.slice();
    floors[floor] = { ...floors[floor], walls: floors[floor].walls.map((wall) => (wall.id === id ? { ...wall, bearing: true } : wall)) };
    this.house = { ...this.house, floors };
  }

  // The railing on a wall up to 6 ft high, and the height of any wall.
  low(floor, x, z, height, rail) {
    const { id } = this.wallAt(floor, x, z);
    this.house = setWallHeights(this.house, floor, [id], height);
    if (rail) this.house = setRail(this.house, floor, 'walls', id, rail);
  }

  // Another roof for the piece over a point: 'flat', 'none', 'gable' or 'hip' with a pitch from
  // 1 to 12 (rise in 12). Only separate rectangles on the highest floor can slope.
  roofAt(x, z, style, pitch) { this.roofChoices.push({ x, z, style, pitch }); }

  add(type, at, changes) {
    const before = partsOf(this.house).length;
    this.house = addPart(this.house, type, at);
    need(partsOf(this.house).length > before, `Couldn't add a ${type} at ${JSON.stringify(at)}.`);
    if (changes) this.house = changePart(this.house, partsOf(this.house).at(-1).id, changes);
  }
  tree(x, z, size = 14, style = 'round') { this.add('tree', p(x, z), { size, style }); }
  bush(x, z, size = 3) { this.add('bush', p(x, z), { size }); }
  // `count` bushes in a row from one point to another, sizes taking turns.
  hedge([x1, z1], [x2, z2], count, sizes = [3]) {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      this.bush(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, sizes[i % sizes.length]);
    }
  }
  path(points, width = 4) { this.run('path', points, { width }); }
  fence(points, style = 'posts') { this.run('railing', points, { style }); }
  run(type, points, changes) {
    for (let i = 1; i < points.length; i++) this.add(type, { a: p(...points[i - 1]), b: p(...points[i]) }, changes);
  }

  // The doors take the side with the fewest things in the way, opening into rooms and not halls.
  turnDoors() {
    const floors = this.house.floors.map((data, floor) => {
      const flights = this.house.stairs.filter((s) => s.floor === floor || s.floor === floor - 1).map((s) => {
        const corners = stairFootprint(s);
        return [Math.min(...corners.map(({ x }) => x)), Math.min(...corners.map(({ z }) => z)), Math.max(...corners.map(({ x }) => x)), Math.max(...corners.map(({ z }) => z))];
      });
      const done = [];
      const openings = data.openings.map((door) => {
        if (door.type !== 'door') return door;
        const wall = data.walls.find(({ id }) => id === door.wallId);
        const around = this.rooms[floor].list;
        const options = [false, true].flatMap((flip) => [undefined, true].map((mirrored) => {
          const { mirrored: _, ...rest } = door;
          const next = { ...rest, flip, ...(mirrored && { mirrored }) };
          const box = swingBox(wall, next);
          const [, , , , open] = box;
          const room = around.find((r) => open.x > r.x1 && open.x < r.x2 && open.z > r.z1 && open.z < r.z2);
          const tight = !room || box[0] < room.x1 - 0.01 || box[1] < room.z1 - 0.01 || box[2] > room.x2 + 0.01 || box[3] > room.z2 + 0.01;
          const posts = (data.columns ?? []).some((c) => touch(box, [c.x - 0.5, c.z - 0.5, c.x + 0.5, c.z + 0.5]));
          const cost = (room ? 0 : 150) + (tight ? 100 : 0) + (posts ? 100 : 0) + (flights.some((s) => touch(box, s)) ? 100 : 0)
            + (done.some((s) => touch(box, s)) ? 10 : 0) + (room && (/hall|gallery|landing|foyer|corridor|passage|lobby/i.test(room.name) || this.open.has(`${floor}:${room.name}`)) ? 2 : 0) + (mirrored ? 0.1 : 0);
          return { next, box, cost };
        }));
        const best = options.sort((a, b) => a.cost - b.cost)[0];
        if (best.cost >= 10) this.warnings.push(`Floor ${floor}: the door at ${JSON.stringify(pointOnWall(wall, door.offset))} swings into something.`);
        done.push(best.box);
        return best.next;
      });
      return { ...data, openings };
    });
    this.house = { ...this.house, floors };
  }

  // What a file check can't see: rooms nobody can reach, and outside parts in each other's way.
  look(house) {
    const problems = [];
    const reached = new Set(['outside']);
    const edges = [...this.edges, ...house.stairs.map((s) => [0, 1].map((up) => {
      const room = this.rooms[s.floor + up]?.list.find((r) => stairFootprint(s).every(({ x, z }) => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2));
      if (!room) problems.push(`The stairs at ${s.x}, ${s.z} don't fit in one room of Floor ${s.floor + up}.`);
      return `${s.floor + up}:${room?.name}`;
    }))];
    for (let before = -1; before !== reached.size;) {
      before = reached.size;
      for (const [a, b] of edges) if (reached.has(a) || reached.has(b)) for (const end of [a, b]) if (end !== 'air') reached.add(end);
    }
    this.rooms.forEach(({ list }, floor) => list.forEach(({ name }) => {
      if (!reached.has(`${floor}:${name}`)) problems.push(`Nobody can reach ${name} on Floor ${floor}.`);
    }));
    house.floors.forEach((data, floor) => (data.balconies ?? []).forEach((deck) => {
      const { hosts } = balconyEdges(data.walls, deck);
      const hasDoor = data.openings.some((o) => (o.type === 'door' || (CUTOUTS[o.type] && o.sill === 0))
        && hosts.some(([a, b]) => nearestOnLine(pointOnWall(data.walls.find(({ id }) => id === o.wallId), o.offset), a, b).gap < 0.1));
      if (!hasDoor) problems.push(`The balcony at ${deck.a.x}, ${deck.a.z} on Floor ${floor} has no door.`);
    }));
    const isIndoors = createIndoors(house);
    const flights = stepsOf(house);
    const onSteps = ({ x, z }, extra = 0) => flights.some(({ frame: { face, along, out }, width, reach }) => {
      const [dx, dz] = [x - face.x, z - face.z];
      const away = dx * out.x + dz * out.z;
      return Math.abs(dx * along.x + dz * along.z) < width / 2 + extra && away > 0 && away < reach + extra;
    });
    for (const { frame, width, reach } of flights) {
      for (const aside of [-width / 2, -width / 4, 0, width / 4, width / 2]) for (const away of [0.5, reach / 2, reach]) {
        if (isIndoors(fromFace(frame, aside, away))) { problems.push(`The steps at ${frame.face.x}, ${frame.face.z} run into the house.`); break; }
      }
    }
    for (const { frame, width, depth, floor } of canopiesOf(house)) {
      if (floor === 0 && [-1, 1].some((side) => isIndoors(fromFace(frame, (side * width) / 2, depth)) || isIndoors(fromFace(frame, (side * width) / 2, 0.5)))) {
        problems.push(`The porch roof at ${frame.face.x}, ${frame.face.z} runs into the house.`);
      }
    }
    const paths = partsOf(house).filter(({ type }) => type === 'path');
    const onPath = (q, extra) => paths.some(({ a, b, width }) => nearestOnLine(q, a, b).gap < width / 2 + extra);
    for (const part of partsOf(house)) {
      const at = part.a ?? part;
      const name = `The ${part.type} at ${at.x}, ${at.z}`;
      if (part.type === 'tree' || part.type === 'bush') {
        const room = part.type === 'bush' ? part.size / 2 : 1;
        const around = Array.from({ length: 8 }, (_, i) => step(part, { x: Math.cos(i * Math.PI / 4), z: Math.sin(i * Math.PI / 4) }, room, 0));
        if ([part, ...around].some(isIndoors)) problems.push(`${name} grows into the house.`);
        if (onSteps(part, room - 0.2)) problems.push(`${name} grows through the steps.`);
        if (onPath(part, room - 0.4)) problems.push(`${name} grows on a path.`);
      } else {
        const long = Math.hypot(part.b.x - part.a.x, part.b.z - part.a.z);
        const ahead = unit(part.a, part.b);
        for (let t = 0.25; t < long; t += 0.5) {
          const q = step(part.a, ahead, t, 0);
          if (isIndoors(q)) { problems.push(`${name} runs through the house.`); break; }
          if (part.type === 'railing' && (onPath(q, -0.1) || onSteps(q, -0.1))) { problems.push(`${name} blocks a path or steps at ${q.x}, ${q.z}.`); break; }
        }
      }
    }
    return problems;
  }

  // Checks everything and returns { house, area, openArea, rooms, warnings, about }.
  finish() {
    this.turnDoors();
    let { house } = this;
    if (house.roof === 'gable' || house.roof === 'hip') {
      const sections = roofSections(house);
      if (!sections.some(({ rect }) => rect)) this.warnings.push(`The ${house.roof} roof shows flat: the highest floor is no rectangle.`);
      for (const { key, rect } of sections) if (rect) house = setRoofSection(house, key, house.roof, this.pitch);
    }
    for (const { x, z, style, pitch } of this.roofChoices) {
      const section = roofSections(house).find(({ polygon }) => inside({ points: polygon[0].map(([a, b]) => p(a, b)), holes: [] }, p(x, z)));
      need(section, `No roof at ${x}, ${z}.`);
      const sloped = style === 'gable' || style === 'hip';
      need(!sloped || section.rect, `The roof at ${x}, ${z} can't slope. It isn't a separate rectangle on the highest floor.`);
      house = setRoofSection(house, section.key, style, sloped ? pitch ?? this.pitch : undefined);
    }
    house = parseHouse(serializeHouse(house));
    const problems = this.look(house);
    const levels = checkSupport(house);
    for (const { floor, invalid, lines, areas, unsupportedParts } of levels) {
      if (invalid) problems.push(`Floor ${floor} has nothing under it: ${JSON.stringify({ lines, areas, parts: unsupportedParts }).slice(0, 500)}`);
    }
    for (const issue of [incomplete(levels), unfinishedStairs(levels), ...collisions(house)]) if (issue) problems.push(`${issue.message} ${JSON.stringify(issue.areas ?? '').slice(0, 200)}`);
    for (const s of house.stairs) if (stairMetrics(house, s).low) problems.push(`Not enough headroom on the stairs at ${s.x}, ${s.z}.`);
    need(!problems.length, `${problems.length} problems:\n- ${problems.join('\n- ')}`);
    const walk = createWalk(house);
    house.floors.forEach((_, floor) => need(walk.start(floor), `Walk can't start on Floor ${floor}.`));
    for (const { frame, reach } of stepsOf(house)) {
      const [from, to] = [fromFace(frame, 0, reach + 1.6), fromFace(frame, 0, -1.6)];
      const end = walk.move({ ...from, y: -house.outside.height, floor: 0 }, to.x - from.x, to.z - from.z);
      need(Math.hypot(end.x - to.x, end.z - to.z) < 0.1 && end.y === 0, `Walk can't get in over the steps at ${frame.face.x}, ${frame.face.z}; it stops at ${end.x.toFixed(1)}, ${end.z.toFixed(1)}.`);
    }
    disposeModel(buildHouse(house));
    const areas = this.rooms.flatMap(({ list }, floor) => list.map((r) => ({ isOpen: this.open.has(`${floor}:${r.name}`), area: (r.x2 - r.x1) * (r.z2 - r.z1) })));
    const sum = (isOpen) => areas.filter((r) => r.isOpen === isOpen).reduce((total, r) => total + r.area, 0);
    return { house, about: this.about, rooms: areas.length, area: sum(false), openArea: sum(true), warnings: this.warnings };
  }
}
