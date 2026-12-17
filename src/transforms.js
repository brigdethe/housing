import { reconcileRoof } from './model/roof.js';
import { addFloor, changeFloor, isStairSpotTaken } from './edits.js';
import { LINTEL, SIZES, fitUnder, isCutout, onGrid, pointOnWall, wallLength } from './house.js';
import { inside, roomKey, spaces } from './spaces.js';
import { HouseFileError, parseHouse, serializeHouse } from './storage.js';
import { attachedTo } from './support.js';
import { nearestOnLine, runsBackwards } from './walls.js';

const key = (p) => [p.x, p.z].join(',');
const same = (p, q) => p.kind === q.kind && p.id === q.id;
export const members = (selection) => selection?.parts ?? (selection ? [selection] : []);

export function toggleMember(selection, part) {
  if (!part) return null;
  const current = members(selection);
  const rest = current.filter((p) => !same(p, part));
  if (rest.length === current.length) rest.push(part);
  return rest.length > 1 ? { kind: 'group', floor: part.floor, parts: rest } : rest[0] ?? null;
}

// Expand the union once, including internal partitions, attached decks and hosted openings.
// Keep the explicit selection separate so toggling a room never deselects another room's parts.
export function contents(house, selection, deleting = false) {
  const { floor } = selection;
  const data = house.floors[floor];
  const parts = members(selection);
  const ids = new Set(parts.filter((p) => p.kind !== 'room').map((p) => p.id));
  const rooms = spaces(data).filter((r) => parts.some((p) => p.kind === 'room' && p.id === r.id));
  const within = (p) => rooms.some((room) => inside(room, p));
  const have = (p) => ids.has(p.id);
  const otherWalls = new Set(spaces(data).filter((room) => !rooms.includes(room)).flatMap((r) => r.wallIds));
  const boundary = new Set(rooms.flatMap((room) => room.wallIds));
  const walls = data.walls.filter((w) => {
    if (have(w)) return true;
    if (boundary.has(w.id)) return !deleting || !otherWalls.has(w.id);
    return !otherWalls.has(w.id) && within(pointOnWall(w, wallLength(w) / 2));
  });
  const hosts = new Set(walls.map((w) => w.id));
  const openings = data.openings.filter((o) => have(o) || hosts.has(o.wallId));
  const columns = (data.columns ?? []).filter((p) => have(p) || within(p));
  const stairs = house.stairs.filter((s) => s.floor === floor && (have(s) || within(s)));
  const balconies = (data.balconies ?? []).filter((deck) => have(deck) ||
    attachedTo(data.walls, deck, walls));
  const loose = openings.filter((o) => !hosts.has(o.wallId));
  const marks = [walls, loose, columns, stairs, balconies].flatMap((items, i) =>
    items.map(({ id }) => ({ id, floor, kind: ['wall', 'opening', 'column', 'stairs', 'balcony'][i] })));
  return { rooms, walls, openings, columns, stairs, balconies, loose, marks, hosts };
}

export function centreOf(group, data) {
  const points = [...group.columns, ...group.stairs,
    ...[...group.walls, ...group.balconies].flatMap(({ a, b }) => [a, b]),
    ...group.loose.map((o) => pointOnWall(data.walls.find((w) => w.id === o.wallId), o.offset))];
  const mid = (axis) => {
    const values = points.map((p) => p[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  return { x: mid('x'), z: mid('z') };
}

function remove(house, floor, group) {
  // Removing contents alone cannot delete a room whose boundary belongs to its neighbours.
  if (group.rooms.some((room) => !room.wallIds.some((id) => group.hosts.has(id)))) return house;
  const before = house.floors[floor];
  const data = { ...before };
  for (const list of ['walls', 'openings', 'columns', 'balconies']) {
    if (group[list].length) data[list] = data[list].filter((p) => !group[list].includes(p));
  }
  const next = changeFloor(house, floor, data);
  if (next.floors[floor].openings.length !== data.openings.length) return house;
  if (group.rooms.some((room) => spaces(next.floors[floor]).some((r) => r.id === room.id))) return house;
  return group.stairs.length ? { ...next, stairs: next.stairs.filter((s) => !group.stairs.includes(s)) } : next;
}

// Work from an immutable snapshot even after the originals have moved or disappeared.
// A rejected proposal never reaches history. The editor still checks support and collisions.
export function transform(house, selection, action, options = {}) {
  const paste = action === 'paste';
  const source = paste ? options.source ?? house : house;
  const floor = paste ? options.floor : selection.floor;
  const data = source.floors[selection.floor];
  const target = house.floors[floor];
  const group = contents(source, selection, action === 'delete');
  if (!group.marks.length) return house;
  if (action === 'delete') return remove(house, floor, group);
  const centre = centreOf(group, data);
  const mirror = action === 'mirror';
  const rotate = action === 'rotate';
  const dx = paste ? options.by?.x ?? onGrid(options.at.x - centre.x) : options.dx ?? 0;
  const dz = paste ? options.by?.z ?? onGrid(options.at.z - centre.z) : options.dz ?? 0;
  const map = ({ x, z }) => {
    if (mirror) return { x: 2 * centre.x - x, z };
    if (rotate) return { x: centre.x - (z - centre.z), z: centre.z + (x - centre.x) };
    return { x: x + dx, z: z + dz };
  };

  let nextId = house.nextId;
  const ids = new Map();
  const fresh = (prefix, id) => {
    if (!paste) return id;
    const copy = prefix + nextId++;
    ids.set(id, copy);
    return copy;
  };
  const replace = (original, items, edit) => {
    if (paste) return [...original, ...items.map(edit)];
    return original.map((item) => items.includes(item) ? edit(item) : item);
  };
  // A shared end follows its selected wall. Refuse folds, merges and cuts below.
  const ends = new Set(group.walls.flatMap((w) => [key(w.a), key(w.b)]));
  const joint = (p) => ends.has(key(p)) ? map(p) : p;
  const walls = paste
    ? replace(target.walls, group.walls, (w) => ({ ...w, id: fresh('w', w.id), a: map(w.a), b: map(w.b) }))
    : data.walls.map((w) => ({ ...w, a: joint(w.a), b: joint(w.b) }));
  const cap = (target.wallHeight ?? SIZES.wallHeight) - LINTEL;
  const openings = replace(target.openings, group.openings, (o) => {
    const result = { ...(isCutout(o) ? fitUnder(o, cap) : o), id: fresh('o', o.id), wallId: ids.get(o.wallId) ?? o.wallId };
    if (mirror && o.type === 'door') {
      if (o.mirrored) delete result.mirrored;
      else result.mirrored = true;
    }
    if (!group.hosts.has(o.wallId)) {
      const old = data.walls.find((w) => w.id === o.wallId);
      const single = group.marks.length === 1;
      const point = single && paste ? options.at : map(pointOnWall(old, o.offset));
      const candidates = walls.filter((w) => !options.wallId || !single || w.id === options.wallId)
        .map((w) => ({ w, ...nearestOnLine(point, w.a, w.b) }))
        .filter(({ gap }) => gap < 1e-6 || (single && options.wallId))
        .sort((p, q) => p.gap - q.gap);
      const best = candidates[0];
      if (!best) return null;
      result.wallId = best.w.id;
      result.offset = paste && single ? onGrid(best.along) : best.along;
      const direction = { a: map(old.a), b: map(old.b) };
      // A standalone paste can adopt another wall's orientation. A rigid group cannot.
      const cross = (direction.b.x - direction.a.x) * (best.w.b.z - best.w.a.z) -
        (direction.b.z - direction.a.z) * (best.w.b.x - best.w.a.x);
      if (!single && Math.abs(cross) > 1e-6) return null;
      if (runsBackwards(direction, best.w)) result.flip = !o.flip;
    }
    return result;
  });
  if (openings.includes(null)) return house;
  const updated = { ...target, walls, openings };
  if (group.columns.length) updated.columns = replace(target.columns ?? [], group.columns,
    (p) => ({ id: fresh('c', p.id), ...map(p) }));
  if (group.balconies.length) updated.balconies = replace(target.balconies ?? [], group.balconies, (deck) => {
    const a = map(deck.a), b = map(deck.b);
    return { ...deck, id: fresh('b', deck.id), a: { x: Math.min(a.x, b.x), z: Math.min(a.z, b.z) },
      b: { x: Math.max(a.x, b.x), z: Math.max(a.z, b.z) } };
  });
  const stairs = replace(house.stairs, group.stairs, (s) => ({
    id: fresh('s', s.id), floor, ...map(s), turn: (mirror ? 4 - s.turn : s.turn + Number(rotate)) % 4,
  }));
  if (paste) {
    const names = (data.roomNames ?? []).filter((r) => r.wallIds.every((id) => ids.has(id)));
    if (names.length) updated.roomNames = [...(target.roomNames ?? []),
      ...names.map(({ wallIds, name }) => ({ name, wallIds: wallIds.map((id) => ids.get(id)) }))];
  }

  const base = stairs.some((s) => !house.floors[s.floor + 1]) ? addFloor(house) : house;
  const next = reconcileRoof({ ...base, nextId, stairs, floors: base.floors.map((f, i) => i === floor ? updated : f) });
  if (stairs.some((s) => isStairSpotTaken(next, s))) return house;
  try {
    parseHouse(serializeHouse(next));
  } catch (error) {
    if (error instanceof HouseFileError) return house;
    throw error;
  }
  const rooms = spaces(updated);
  if (spaces(target).some((r) => !rooms.some((after) => after.id === r.id))) return house;
  if (!paste && rooms.length !== spaces(target).length) return house;
  if (paste && spaces(data).some((r) => r.wallIds.every((id) => ids.has(id)) &&
      !rooms.some((after) => after.id === roomKey(r.wallIds.map((id) => ids.get(id)))))) return house;
  if (paste && options.onPlaced) {
    const parts = members(selection).map(({ kind, id }) => ({
      kind, floor, id: kind === 'room' ? roomKey(JSON.parse(id).map((w) => ids.get(w))) : ids.get(id),
    }));
    options.onPlaced(parts.length === 1 ? parts[0] : { kind: 'group', parts, floor });
  }
  return serializeHouse(next) === serializeHouse(house) ? house : next;
}
