import { distance, unit } from './house.js';
import { contains, findRooms, removeStraightPoints } from './rooms.js';

const pointKey = (p) => [p.x, p.z].join(',');
const edge = (a, b) => [pointKey(a), pointKey(b)].sort().join('|');
const cache = new WeakMap();
export const roomKey = (ids) => JSON.stringify([...ids].sort());
export const inside = (room, p) => contains(room.points, p) && !room.holes.some((hole) => contains(hole.points, p));

function rectangle(corners) {
  if (corners.length !== 4) return null;
  const origin = corners.reduce((a, b) => a.z < b.z || (a.z === b.z && a.x < b.x) ? a : b);
  const i = corners.indexOf(origin);
  const [right, far, down] = [1, 2, 3].map((by) => corners[(i + by) % 4]);
  const x = unit(origin, right);
  const z = unit(origin, down);
  if (Math.abs(x.x * z.x + x.z * z.z) > 1e-6 ||
    distance(far, { x: right.x + down.x - origin.x, z: right.z + down.z - origin.z }) > 2e-6) return null;
  return { origin, right, down, x, z, width: distance(origin, right), depth: distance(origin, down) };
}

// Room identity follows its boundary through moves. Disconnected enclosures
// subtract area from their immediate parent only, including subdivided islands.
export function spaces(floor) {
  if (cache.has(floor)) return cache.get(floor);
  const edges = new Map(floor.walls.map(({ a, b, id }) => [edge(a, b), id]));
  const names = new Map(floor.roomNames?.map(({ wallIds, name }) => [roomKey(wallIds), name]));
  const rooms = findRooms(floor.walls).map(({ points, area }) => {
    const wallIds = points.map((a, i) => edges.get(edge(a, points[(i + 1) % points.length])));
    const id = roomKey(wallIds);
    const corners = removeStraightPoints(points);
    return { id, points, wallIds, area, corners, box: rectangle(corners), name: names.get(id) ?? '', holes: [] };
  }).sort((a, b) => a.area - b.area);
  const vertices = new Map(rooms.map((room) => [room, new Set(room.points.map(pointKey))]));
  for (const room of rooms) {
    // Faces touching even at a single vertex are already accounted for by
    // the face walk. A ray cast on a shared vertex would be ambiguous.
    const parent = rooms.find((other) => other.area > room.area &&
      contains(other.points, room.points[0]) && !room.points.some((p) => vertices.get(other).has(pointKey(p))));
    parent?.holes.push(room);
  }
  for (const room of rooms.reverse()) {
    for (const hole of room.holes) room.area -= hole.area;
  }
  cache.set(floor, rooms);
  return rooms;
}

export const spaceById = (floor, id) => spaces(floor).find((room) => room.id === id);

// A junction added to a straight edge changes wall ids but not the outline.
// A partition through the room, however, creates new rooms with no inherited name.
export function reconcileNames(before, after) {
  if (!before.roomNames) return after;
  const shape = (room) => JSON.stringify(room.corners.map(pointKey).sort());
  const named = spaces(before).filter((room) => room.name);
  const roomNames = [];
  for (const room of spaces(after)) {
    const old = named.find((other) => other.id === room.id || shape(other) === shape(room));
    if (old) roomNames.push({ wallIds: room.wallIds, name: old.name });
  }
  const { roomNames: previous, ...rest } = after;
  return roomNames.length ? { ...rest, roomNames } : rest;
}

export function renameRoom(house, floor, id, name) {
  const data = house.floors[floor];
  const room = spaceById(data, id);
  if (!room || typeof name !== 'string' || name.length > 60 || name.trim() === room.name) return house;
  const roomNames = (data.roomNames ?? []).filter((entry) => roomKey(entry.wallIds) !== id);
  if (name.trim()) roomNames.push({ wallIds: room.wallIds, name: name.trim() });
  const floors = house.floors.slice();
  floors[floor] = { ...data, roomNames };
  if (!roomNames.length) delete floors[floor].roomNames;
  return { ...house, floors };
}
