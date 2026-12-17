import { SIZES, distance, findOpeningSlot, pointOnWall, sizeOf, wallLength } from './house.js';

// Points this close, in feet, count as the same point.
const JOIN = 0.01;
const SHORTEST = 0.1;
const DIGITS = 1e6;
const EPS = 1e-9;

// Adding 0 turns -0 into 0.
const round = (value) => Math.round(value * DIGITS) / DIGITS + 0;
const roundPoint = (p) => ({ x: round(p.x), z: round(p.z) });

export const isSamePoint = (p, q) => distance(p, q) <= JOIN;
const isTooShort = (p, q) => distance(p, q) < SHORTEST - 1 / DIGITS;

// How far along a-b (in feet) the point nearest to `p` lies, and its distance from `p`.
export function nearestOnLine(p, a, b) {
  const length = distance(a, b);
  if (length === 0) return { along: 0, gap: distance(p, a) };
  const ux = (b.x - a.x) / length;
  const uz = (b.z - a.z) / length;
  const along = Math.min(length, Math.max(0, (p.x - a.x) * ux + (p.z - a.z) * uz));
  return { along, gap: distance(p, { x: a.x + ux * along, z: a.z + uz * along }) };
}

// Whether `p` is close enough to the line a-b that the corner there can go.
export const isStraight = (p, a, b) => nearestOnLine(p, a, b).gap <= JOIN;

// While connecting, walls are "pieces":
//   a, b     shared point objects, so pieces that meet hold the same object
//   id       null for a new piece, until the end
//   cutFrom  id of the wall a new piece was cut from
//   sources  ids of every drawn wall this piece is part of, for its openings

const idNumber = (piece) => (piece.id === null ? Infinity : Number(piece.id.slice(1)));
const lowerId = (p, q) => (idNumber(q) < idNumber(p) ? q : p);
const combineSources = (p, q) => [...new Set([...p.sources, ...q.sources])];
const otherEnd = (piece, point) => (piece.a === point ? piece.b : piece.a);
const touches = (piece, point) => piece.a === point || piece.b === point;
const moveEnd = (piece, from, to) => ({
  ...piece,
  a: piece.a === from ? to : piece.a,
  b: piece.b === from ? to : piece.b,
});

function nearestPoint(points, p) {
  let best = null;
  let bestGap = JOIN + EPS;
  for (const point of points) {
    const gap = distance(point, p);
    if (gap <= bestGap && (best === null || gap < bestGap)) {
      best = point;
      bestGap = gap;
    }
  }
  return best;
}

function sharedPoint(points, p) {
  let point = nearestPoint(points, p);
  if (!point) {
    point = roundPoint(p);
    points.push(point);
  }
  return point;
}

function joinEnds(walls) {
  const points = [];
  return walls
    .map((wall) => ({
      id: wall.id,
      cutFrom: wall.id,
      bearing: Boolean(wall.bearing),
      height: wall.height,
      rail: wall.rail,
      sources: [wall.id],
      a: sharedPoint(points, roundPoint(wall.a)),
      b: sharedPoint(points, roundPoint(wall.b)),
    }))
    .filter((piece) => piece.a !== piece.b);
}

function crossing(p, q) {
  const px = p.b.x - p.a.x;
  const pz = p.b.z - p.a.z;
  const qx = q.b.x - q.a.x;
  const qz = q.b.z - q.a.z;
  const turn = px * qz - pz * qx;
  if (Math.abs(turn) <= EPS * distance(p.a, p.b) * distance(q.a, q.b)) return null;
  const dx = q.a.x - p.a.x;
  const dz = q.a.z - p.a.z;
  const t = (dx * qz - dz * qx) / turn;
  const s = (dx * pz - dz * px) / turn;
  if (t < 0 || t > 1 || s < 0 || s > 1) return null;
  return { x: p.a.x + px * t, z: p.a.z + pz * t };
}

// Cuts pieces where they cross and where an end lies on another piece.
function splitPieces(pieces) {
  const points = [...new Set(pieces.flatMap((piece) => [piece.a, piece.b]))];
  const cuts = pieces.map((piece) => new Set(points.filter((p) => isStraight(p, piece.a, piece.b))));
  for (let i = 0; i < pieces.length; i += 1) {
    for (let j = i + 1; j < pieces.length; j += 1) {
      // Pieces sharing an end can't cross anywhere else.
      if (touches(pieces[i], pieces[j].a) || touches(pieces[i], pieces[j].b)) continue;
      const at = crossing(pieces[i], pieces[j]);
      if (!at) continue;
      const point = sharedPoint(points, at);
      cuts[i].add(point);
      cuts[j].add(point);
    }
  }
  return pieces.flatMap((piece, i) => {
    const { a, b } = piece;
    const inner = [...cuts[i]]
      .filter((p) => p !== a && p !== b)
      .map((p) => ({ p, along: nearestOnLine(p, a, b).along }))
      .sort((m, n) => m.along - n.along)
      .map(({ p }) => p);
    const stops = [a, ...inner, b];
    return stops.slice(1).map((stop, k) => ({ ...piece, id: k === 0 ? piece.id : null, a: stops[k], b: stop }));
  });
}

function removeRepeats(pieces) {
  const kept = [];
  for (const piece of pieces) {
    const i = kept.findIndex((other) => touches(other, piece.a) && touches(other, piece.b));
    if (i < 0) kept.push(piece);
    else kept[i] = { ...lowerId(kept[i], piece), bearing: kept[i].bearing || piece.bearing, sources: combineSources(kept[i], piece) };
  }
  return kept;
}

// Removes the first piece that is too short, closing the gap it would leave.
// Returns null when there is none.
function removeShort(pieces) {
  const short = pieces.find((piece) => isTooShort(piece.a, piece.b));
  if (!short) return null;
  const rest = pieces.filter((piece) => piece !== short);

  // Move whichever end bends fewer walls; on a tie, the one that spares the older wall.
  const bentBy = (from, to) =>
    rest.flatMap((piece, i) => {
      if (!touches(piece, from)) return [];
      const far = otherEnd(piece, from);
      return isStraight(from, far, to) || isStraight(to, far, from) ? [] : [i];
    });
  const bentByA = bentBy(short.a, short.b);
  const bentByB = bentBy(short.b, short.a);
  const moveA = bentByA.length < bentByB.length || (bentByA.length === bentByB.length && bentByA[0] > bentByB[0]);
  const [from, to] = moveA ? [short.a, short.b] : [short.b, short.a];

  // The next piece along is now the first of its wall, so it takes the id.
  const heir = short.id === null ? undefined : rest.find((piece) => piece.id === null && piece.cutFrom === short.id);
  return rest
    .map((piece) => moveEnd(piece === heir ? { ...piece, id: short.id } : piece, from, to))
    .filter((piece) => piece.a !== piece.b);
}

// Pieces that can be one wall: nothing about them differs.
const isAlike = (p, q) => p.bearing === q.bearing && p.height === q.height && p.rail === q.rail;

// Joins the first two pieces that carry on in a straight line with nothing else
// meeting them. Returns null when there are none.
function mergeStraight(pieces) {
  const meeting = new Map();
  for (const piece of pieces) {
    for (const point of [piece.a, piece.b]) meeting.set(point, [...(meeting.get(point) ?? []), piece]);
  }
  for (const [point, group] of meeting) {
    if (group.length !== 2) continue;
    const [p, q] = group;
    if (!isAlike(p, q) || !isStraight(point, otherEnd(p, point), otherEnd(q, point))) continue;
    const kept = lowerId(p, q);
    const gone = kept === p ? q : p;
    const merged = { ...moveEnd(kept, point, otherEnd(gone, point)), sources: combineSources(p, q) };
    return pieces.filter((piece) => piece !== gone).map((piece) => (piece === kept ? merged : piece));
  }
  return null;
}

function settle(walls) {
  let pieces = joinEnds(walls);
  // Moving an end can make a new crossing, so repeat until nothing changes.
  // Each change removes a piece or adds a junction; the limit is only a backstop.
  for (let left = 1000 + 50 * walls.length; left > 0; left -= 1) {
    const split = removeRepeats(splitPieces(pieces));
    const next = removeShort(split) ?? mergeStraight(split);
    if (!next && split.every((piece, i) => piece.a === pieces[i].a && piece.b === pieces[i].b)) return split;
    pieces = next ?? split;
  }
  return pieces;
}

// Whether walls are joined the way connectFloor leaves them. Joining takes far too long
// on many walls that aren't, so a file is checked with this first. It rounds and measures
// just as joining does, so joining has nothing left to do on walls that pass.
export function isConnected(walls) {
  const points = new Map();
  const shared = (end) => {
    const p = roundPoint(end);
    const key = `${p.x},${p.z}`;
    if (!points.has(key)) points.set(key, { x: p.x, z: p.z, meeting: [] });
    return points.get(key);
  };
  const pieces = walls.map((wall) => {
    const [a, b] = [shared(wall.a), shared(wall.b)];
    const piece = {
      bearing: Boolean(wall.bearing),
      height: wall.height,
      rail: wall.rail,
      a,
      b,
      left: Math.min(a.x, b.x) - JOIN - EPS,
      right: Math.max(a.x, b.x) + JOIN + EPS,
      top: Math.min(a.z, b.z) - JOIN - EPS,
      bottom: Math.max(a.z, b.z) + JOIN + EPS,
    };
    a.meeting.push(piece);
    b.meeting.push(piece);
    return piece;
  });
  const isOn = (p, { a, b }) => isStraight(p, a, b) || nearestPoint([a, b], p) !== null;

  if (pieces.some(({ a, b }) => isTooShort(a, b))) return false;
  for (const point of points.values()) {
    for (const piece of pieces) {
      if (point.x < piece.left || point.x > piece.right || point.z < piece.top || point.z > piece.bottom) continue;
      if (!touches(piece, point) && isOn(point, piece)) return false;
    }
    // Two walls in a straight line would have been merged.
    if (point.meeting.length === 2) {
      const [p, q] = point.meeting;
      if (isAlike(p, q) && isStraight(point, otherEnd(p, point), otherEnd(q, point))) return false;
    }
  }
  for (let i = 0; i < pieces.length; i += 1) {
    const p = pieces[i];
    for (let j = i + 1; j < pieces.length; j += 1) {
      const q = pieces[j];
      if (p.left > q.right || q.left > p.right || p.top > q.bottom || q.top > p.bottom) continue;
      const [hasA, hasB] = [touches(p, q.a), touches(p, q.b)];
      if (hasA && hasB) return false;
      if (!hasA && !hasB && crossing(p, q)) return false;
    }
  }
  return true;
}

// The pieces of an opening's own wall that contain its centre, nearest first and
// otherwise in order. There are several only when the centre is on a junction.
function homesFor(wallId, centre, walls, sources) {
  const spots = walls
    .map((wall) => ({ wall, ...nearestOnLine(centre, wall.a, wall.b) }))
    .filter((_, i) => sources[i].includes(wallId));
  const nearest = Math.min(...spots.map((spot) => spot.gap));
  const isNearest = (spot) => spot.gap <= nearest + 1 / DIGITS;
  return [
    ...spots.filter(isNearest),
    ...spots.filter((spot) => !isNearest(spot) && spot.gap <= nearest + JOIN),
  ];
}

export const runsBackwards = (p, q) =>
  (p.b.x - p.a.x) * (q.b.x - q.a.x) + (p.b.z - p.a.z) * (q.b.z - q.a.z) < 0;

// Seats openings one at a time: first those that can stay where they are, then
// those that must slide. `seat(opening, seated, mustStay)` returns the opening in
// its new place, or null when it has none. Openings left without a place are dropped.
export function seatInTurn(openings, seat) {
  const places = new Map();
  for (const mustStay of [true, false]) {
    for (const opening of openings) {
      if (places.has(opening)) continue;
      const place = seat(opening, [...places.values()], mustStay);
      if (place) places.set(opening, place);
    }
  }
  return openings.filter((opening) => places.has(opening)).map((opening) => places.get(opening));
}

// Whether two positions along a wall differ by no more than rounding.
export const isSamePlace = (p, q) => Math.abs(p - q) <= 1 / DIGITS;

// Seats each opening on the first of its wall's pieces that has room.
function seatOpenings(floorData, walls, sources) {
  return seatInTurn(floorData.openings, (opening, seated, mustStay) => {
    const oldWall = floorData.walls.find((w) => w.id === opening.wallId);
    if (!oldWall) return null;
    const centre = pointOnWall(oldWall, opening.offset);
    for (const { wall, along } of homesFor(opening.wallId, centre, walls, sources)) {
      const slot = findOpeningSlot({ walls, openings: seated }, wall.id, opening, along);
      if (slot === null || (mustStay && !isSamePlace(slot, along))) continue;
      // Rounding up must not push the opening past the end of the wall.
      const last = wallLength(wall) - SIZES.openingMargin - sizeOf(opening).width / 2;
      const offset = Math.min(round(slot), Math.floor((last + EPS) * DIGITS) / DIGITS);
      // On a reversed wall, flipping keeps the swing on the same side of the plan.
      const flip = runsBackwards(oldWall, wall) ? !opening.flip : opening.flip;
      return { ...opening, wallId: wall.id, offset, flip };
    }
    return null;
  });
}

// Tidies a floor after its walls change: joins ends, splits walls where they
// meet, merges what is left over and moves the openings to match.
export function connectFloor(floorData, nextId) {
  const pieces = settle(floorData.walls);
  const walls = pieces.map(({ id, a, b, bearing, height, rail }) => ({
    id: id ?? `w${nextId++}`, a: { ...a }, b: { ...b }, ...(bearing && { bearing }), ...(height !== undefined && { height }),
    ...(rail && { rail }),
  }));
  const openings = seatOpenings(floorData, walls, pieces.map((piece) => piece.sources));
  return { floor: { ...floorData, walls, openings }, nextId };
}
