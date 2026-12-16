import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { accessoryCorners, SIZES, elevations, step, unit } from '../house.js';
import { ceilingOf, wallHeights } from '../heights.js';
import { contains, findOutlines } from '../rooms.js';
import { outlined, white } from './ink.js';
import { combine, cutHoles, edgesOf, fromRings, planLines, raise, strip, toRings } from './shapes.js';
import { joinWalls, outerArea } from './wall-plan.js';

// Measured straight up, on flat and sloped roofs alike.
const ROOF = 0.5;
const DEFAULT_PITCH = 6;
const OVERHANG = 1;
// How far a corner may be from a true rectangle, and how alike the sides of a square are.
const TOLERANCE = 0.05;

// The highest floor with a closed outline, or -1.
const roofLevel = (house) => house.floors.findLastIndex(({ walls }) => findOutlines(walls).length > 0);

// The rectangle these corners make, or null. `way` runs along the longer side, or along the
// side nearest to x on a square. `long` and `wide` reach from the middle to the corners.
function rectangleOf(corners) {
  if (corners.length !== 4) return null;
  const [a, b, c, d] = corners;
  const middle = { x: (a.x + b.x + c.x + d.x) / 4, z: (a.z + b.z + c.z + d.z) / 4 };
  // Each side is averaged with the one across from it.
  const sides = [[a, b, c, d], [b, c, d, a]].map(([p, q, r, s]) => {
    const side = { x: (q.x - p.x + r.x - s.x) / 4, z: (q.z - p.z + r.z - s.z) / 4 };
    return { way: unit({ x: 0, z: 0 }, side), half: Math.hypot(side.x, side.z) };
  });
  const [first, second] = sides;
  const isTrue = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([ahead, aside], i) => {
    const { x, z } = step(middle, first.way, ahead * first.half, aside * second.half);
    return Math.hypot(corners[i].x - x, corners[i].z - z) <= TOLERANCE;
  });
  if (!isTrue) return null;

  const isSquare = 2 * Math.abs(first.half - second.half) <= TOLERANCE;
  sides.sort((p, q) => (isSquare ? Math.abs(q.way.x) - Math.abs(p.way.x) : q.half - p.half));
  const wide = sides[1].half;
  return { middle, way: sides[0].way, long: isSquare ? wide : sides[0].half, wide };
}

const decksAbove = (house, level) => (house.floors[level + 1]?.balconies ?? [])
  .map((item) => toRings(accessoryCorners('balcony', item)));

// Retain the original polygon for an untouched footprint. A cut through
// a rectangle may leave rectangular pieces, but neither can carry its slope.
function clearDecks(area, decks) {
  if (!decks.length) return area;
  return area.flatMap((polygon) => {
    try {
      const blockers = decks.filter((deck) => combine('intersection', polygon, deck).length);
      return blockers.length ? combine('difference', polygon, ...blockers) : [polygon];
    } catch {
      // Omit an uncertain footprint rather than building through a deck.
      return [];
    }
  });
}

export function roofProblem(house, style) {
  if (style === 'none') return null;
  const level = roofLevel(house);
  if (level < 0) return 'open';
  if (style === 'flat') return null;
  const { walls, wallThickness } = house.floors[level];
  if (!findOutlines(walls).every(rectangleOf)) return 'shape';
  const decks = decksAbove(house, level);
  if (decks.length) {
    const area = outerArea(walls, wallThickness);
    if (!clearDecks(area, decks).some((polygon) => area.includes(polygon))) return 'balcony';
  }
  return null;
}

// The roof to show. The saved choice stays as it is, so a slope returns once the shape allows it.
export function effectiveRoof(house) {
  const problem = roofProblem(house, house.roof);
  if (problem === 'open') return 'none';
  return problem ? 'flat' : house.roof;
}

// Triangles covering some flat shapes whose corners bulge outwards.
function fillShapes(shapes) {
  const points = shapes.flatMap(([first, ...rest]) =>
    rest.slice(1).flatMap((corner, i) => [first, rest[i], corner].flat()));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Separating axes for two rotated rectangles. On each axis their projected
// radii grow linearly with the eave length. Keep at least one separating gap.
function clearance(a, b, THICK) {
  const across = ({ x, z }) => ({ x: -z, z: x });
  const projection = (v, axis) => Math.abs(v.x * axis.x + v.z * axis.z);
  const delta = { x: a.middle.x - b.middle.x, z: a.middle.z - b.middle.z };
  return Math.max(...[a.way, across(a.way), b.way, across(b.way)].map((axis) => {
    let gap = projection(delta, axis);
    let growth = 0;
    for (const { way, long, wide } of [a, b]) {
      const x = projection(way, axis);
      const z = projection(across(way), axis);
      gap -= x * (long + THICK / 2) + z * (wide + THICK / 2);
      growth += x + z;
    }
    return (gap - 0.001) / growth;
  }));
}

// Irregular flat neighbours cannot grow eaves. Check the full expanded
// rectangle and shorten it only where it would intrude on their footprint.
function irregularClearance({ middle, way, long, wide }, polygon, thickness, limit) {
  const overlaps = (eave) => {
    const margin = thickness / 2 + eave + 0.001;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) =>
      step(middle, way, x * (long + margin), z * (wide + margin)));
    return combine('intersection', toRings(corners), polygon).length;
  };
  try {
    if (!overlaps(limit)) return limit;
    let low = 0;
    while (limit - low > 0.001) {
      const mid = (limit + low) / 2;
      if (overlaps(mid)) limit = mid;
      else low = mid;
    }
    return low;
  } catch {
    return 0;
  }
}

// A gable or hip roof whose underside meets the outer top edges of the walls.
function addSlopes(group, { middle, way, long, wide }, style, base, overhang, THICK, pitch) {
  const rise = pitch / 12;
  const isGable = style === 'gable';
  const [wallEnd, wallSide] = [long + THICK / 2, wide + THICK / 2];
  const [end, side] = [wallEnd + overhang, wallSide + overhang];
  const ridge = isGable ? end : long - wide;
  const eaves = base - overhang * rise + ROOF;
  const peak = base + wallSide * rise + ROOF;
  const at = (ahead, height, aside) => {
    const { x, z } = step(middle, way, ahead, aside);
    return [x, height, z];
  };

  // The corners of the eaves in order, and the ends of the ridge.
  const [a, b, c, d] = [at(-end, eaves, -side), at(end, eaves, -side), at(end, eaves, side), at(-end, eaves, side)];
  const [p, q] = [at(-ridge, peak, 0), at(ridge, peak, 0)];
  // On a square the hip roof's ridge is a single point.
  const slopes = ridge === 0 ? [[a, p, b], [c, p, d]] : [[a, p, q, b], [c, q, p, d]];
  if (!isGable) slopes.push([b, q, c], [d, p, a]);
  const rim = isGable ? [a, b, q, c, d, p] : [a, b, c, d];

  const under = ([x, height, z]) => [x, height - ROOF, z];
  outlined(group, fillShapes([
    ...slopes,
    ...slopes.map((slope) => slope.map(under).reverse()),
    ...rim.map((corner, i) => [corner, rim[(i + 1) % rim.length]]).map(([from, to]) => [from, to, under(to), under(from)]),
  ]));

  // The walls below and the roof above already draw the edges of the gable ends.
  if (!isGable) return;
  const gableEnd = (ahead) => [at(ahead, base, -wallSide), at(ahead, peak - ROOF, 0), at(ahead, base, wallSide)];
  const endWall = new Mesh(fillShapes([gableEnd(wallEnd), gableEnd(-wallEnd).reverse()]), white);
  endWall.name = 'Gable wall';
  group.add(endWall);
}

// Takes out the parts of an area that are narrower than a wall.
function withoutSlivers(area, THICK) {
  // A little less than half a wall, so parts exactly as wide as a wall stay.
  const half = THICK / 2 - 0.001;
  const alongEdges = (polygons) => edgesOf(polygons).map(([a, b]) =>
    strip({ a, b }, -half, Math.hypot(b.x - a.x, b.z - a.z) + half, half));
  const reach = ([outside]) => {
    const [xs, zs] = [0, 1].map((axis) => outside.map((point) => point[axis]));
    return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  };
  return area.flatMap((polygon) => {
    try {
      // Narrow parts vanish when the edges are taken off, and don't come back with them.
      const core = combine('difference', [polygon], ...alongEdges([polygon]));
      if (core.length === 0) return [];
      const kept = combine('union', core, ...alongEdges(core));
      // The short tips of sharp corners stay.
      const slivers = combine('difference', [polygon], kept).filter((part) => reach(part) > 2 * THICK);
      return cutHoles([polygon], slivers);
    } catch {
      return [polygon];
    }
  });
}

// `drawn` and `posts` are lines the house already has where this roof starts; see planLines.
function addFlat(group, area, base, drawn, posts) {
  if (area.length === 0) return;
  group.add(new Mesh(raise(fromRings(area), base, base + ROOF), white));
  group.add(planLines(area, base + ROOF, base, { drawn, posts }));
}

// Where walls that reach the roof already draw a line under it.
function wallEdges(house, level) {
  const { walls, wallThickness, ...data } = house.floors[level];
  const heights = wallHeights(house)[level];
  const full = walls.filter(({ id }) => heights.get(id) >= ceilingOf(data));
  return edgesOf(joinWalls({ walls: full, wallThickness, openings: [] }).whole);
}

// The level and exposed boundary identify a section across reordering and
// interior edits. Polygon clipping emits closed rings in consistent order.
function sectionKey(level, polygon) {
  return JSON.stringify([level, polygon], (_, n) => typeof n === 'number' ? Math.round(n * 1e6) : n);
}

const sloped = (style) => style === 'gable' || style === 'hip';
export function validRoofChoice(section, style, pitch) {
  if (sloped(style)) return Boolean(section.rect) && Number.isInteger(pitch) && pitch >= 1 && pitch <= 12;
  return (style === 'flat' || style === 'none') && pitch === undefined;
}

export function roofSections(house) {
  const top = roofLevel(house);
  if (top < 0) return [];
  const fallback = effectiveRoof(house);
  const overrides = new Map(house.roofSections?.map((entry) => [entry.key, entry]));
  const levels = elevations(house);
  const sections = [];
  let covered = [];
  for (let level = top; level >= 0; level--) {
    const floor = house.floors[level];
    const thickness = floor.wallThickness ?? SIZES.wallThickness;
    const area = outerArea(floor.walls, thickness);
    const decks = decksAbove(house, level);
    const exposed = level === top ? clearDecks(area, decks) : withoutSlivers(cutHoles(area, [...covered, ...decks]), thickness);
    const outlines = level === top ? findOutlines(floor.walls) : [];
    const upper = edgesOf(covered);
    const base = levels[level + 1] - SIZES.slab;
    for (const polygon of exposed) {
      const key = sectionKey(level, polygon);
      const boundary = polygon[0].map(([x, z]) => ({ x, z }));
      const matches = outlines.filter(([corner]) => contains(boundary, corner) || boundary.some((p) => p.x === corner.x && p.z === corner.z));
      const clipped = level === top && !area.includes(polygon);
      const rect = !clipped && matches.length === 1 ? rectangleOf(matches[0]) : null;
      const inherited = rect || fallback === 'none' ? fallback : 'flat';
      const section = { key, level, base, polygon, upper, rect, thickness, decks, clipped, terrace: level < top, inherited };
      const edit = overrides.get(key);
      const valid = edit && validRoofChoice(section, edit.style, edit.pitch);
      sections.push({ ...section, style: valid ? edit.style : inherited, pitch: valid ? edit.pitch ?? DEFAULT_PITCH : DEFAULT_PITCH });
    }
    covered = area;
  }
  return sections;
}

function withOverrides(house, entries) {
  const next = { ...house };
  if (entries.length) next.roofSections = entries;
  else delete next.roofSections;
  return next;
}

export function setRoofSection(house, key, style, pitch) {
  const section = roofSections(house).find((item) => item.key === key);
  if (!section) return house;
  if (sloped(style) && pitch === undefined) pitch = section.pitch;
  if (!validRoofChoice(section, style, pitch)) return house;
  if (section.style === style && (pitch === undefined || pitch === section.pitch)) return house;
  const entries = (house.roofSections ?? []).filter((entry) => entry.key !== key);
  if (style !== section.inherited || (pitch && pitch !== DEFAULT_PITCH)) {
    entries.push(sloped(style) ? { key, style, pitch } : { key, style });
  }
  return withOverrides(house, entries);
}

// Drop obsolete boundaries immediately, so recreating an old outline cannot
// bring back an unrelated choice. Undo retains the complete previous house.
export function reconcileRoof(house, previous) {
  if (!house.roofSections) return house;
  const sections = roofSections(house);
  const available = new Map(sections.map((section) => [section.key, section]));
  const kept = [];
  let before;
  for (const entry of house.roofSections) {
    const { key, style, pitch } = entry;
    let section = available.get(key);
    // Thickness changes and wall resizes can shift exposed edges. Only
    // migrate across a one-to-one overlap, never across a split or merge.
    if (!section && previous) {
      before ??= roofSections(previous);
      const old = before.find((item) => item.key === key);
      if (!old) continue;
      const overlaps = (a) => (b) => a.level === b.level && a.terrace === b.terrace &&
        combine('intersection', [a.polygon], [b.polygon]).length;
      try {
        const matches = sections.filter(overlaps(old));
        if (matches.length === 1 && before.filter(overlaps(matches[0])).length === 1) section = matches[0];
      } catch {
        // An ambiguous polygon cannot safely inherit an edit.
      }
    }
    if (section && validRoofChoice(section, style, pitch)) {
      kept.push(section.key === key ? entry : { ...entry, key: section.key });
    }
  }
  return kept.length === house.roofSections.length && kept.every((entry, i) => entry === house.roofSections[i])
    ? house : withOverrides(house, kept);
}

export function buildRoof(house) {
  if (house.roof === 'none' && !house.roofSections) return null;
  const group = new Group();
  group.name = 'Roof';
  const sections = roofSections(house);
  const lines = new Map();
  for (const section of sections) {
    const { style, level, polygon, upper, base, rect, thickness, pitch } = section;
    if (style === 'none') continue;
    const start = group.children.length;
    if (style === 'flat') {
      if (!lines.has(level)) lines.set(level, [...wallEdges(house, level), ...upper]);
      addFlat(group, [polygon], base, lines.get(level), upper.map(([corner]) => corner));
    } else {
      let overhang = OVERHANG;
      for (const other of sections) {
        if (other === section || level !== other.level) continue;
        overhang = other.rect ? Math.min(overhang, clearance(rect, other.rect, thickness))
          : irregularClearance(rect, other.polygon, thickness, overhang);
        if (overhang <= 0) break;
      }
      for (const deck of section.decks) {
        if (overhang <= 0) break;
        overhang = irregularClearance(rect, deck, thickness, overhang);
      }
      addSlopes(group, rect, style, base, Math.max(0, overhang), thickness, pitch);
    }
    for (const piece of group.children.slice(start)) {
      piece.userData.level = level;
      piece.userData.section = section.key;
    }
  }
  return group.children.length ? group : null;
}
