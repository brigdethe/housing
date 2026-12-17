import { BoxGeometry, ExtrudeGeometry, Group, Matrix4, Mesh, Shape, Vector2, Vector3 } from 'three';
import { stairProfile } from '../stairs.js';
import { contains, findOutlines } from '../rooms.js';
import { balconyEdges } from '../support.js';
import { wallHeights } from '../heights.js';
import { SIZES, elevations, UPHILL, stairFootprint } from '../house.js';
import { RAIL_HEIGHT, raisedBy } from '../outside.js';
import { buildOutside } from './garden.js';
import { buildRailing } from './railing.js';
import { isShared, outlined, surface, white } from './ink.js';
import { addOpeningParts } from './openings.js';
import { buildRoof } from './roof.js';
import { cutHoles, edgesOf, fromRings, planLines, raise, toRings } from './shapes.js';
import { outerArea } from './wall-plan.js';
import { buildWallShell } from './wall-shell.js';

export { fromRings, raise, toRings };

// Turns house data into shapes. Plan x is world x, plan z is world z and height is y.
// Plan areas are polygon-clipping data, as described in shapes.js.

const { slab: SLAB, stairs: STAIRS } = SIZES;
export const STEPS = stairProfile({}).count;

function addSlab(group, area, holes, from, to) {
  const slab = cutHoles(area, holes);
  if (slab.length === 0) return;
  group.add(new Mesh(raise(fromRings(slab), from, to), white));
  // The walls standing on the edge already draw the line there.
  const lines = planLines(slab, from, to, { drawn: edgesOf(area) });
  lines.userData.slab = { slab, from, to };
  group.add(lines);
}

function buildFloor(data, level, stairs, base, { wallTops, fillers, heights, drop }) {
  const group = new Group();
  group.name = `Floor ${level + 1}`;
  const { wallHeight: WALL = SIZES.wallHeight, wallThickness = SIZES.wallThickness } = data;
  const outlines = level && data.columns?.length ? findOutlines(data.walls) : [];
  for (const { x, z } of data.columns ?? []) {
    if (level && !outlines.some((loop) => contains(loop, { x, z }))) {
      outlined(group, new BoxGeometry(SIZES.column, SLAB, SIZES.column), [x, base - SLAB / 2, z]).name = 'Column base';
    }
    // Downstairs they stand on the ground.
    const foot = level ? 0 : drop;
    outlined(group, new BoxGeometry(SIZES.column, WALL + foot, SIZES.column), [x, base + (WALL - foot) / 2, z]).name = 'Column';
  }
  for (const item of data.balconies ?? []) {
    const { a, b } = item;
    const first = group.children.length;
    const slab = new BoxGeometry(b.x - a.x, SLAB, b.z - a.z);
    outlined(group, slab, [(a.x + b.x) / 2, base - SLAB / 2, (a.z + b.z) / 2]).name = 'Balcony';
    const { rails } = balconyEdges(data.walls, item);
    const styled = item.rail ? buildRailing(rails.map((run) => run.map((p) => ({ ...p, y: base }))), item.rail, RAIL_HEIGHT) : [];
    if (styled.length) group.add(...styled);
    const posts = new Set();
    for (const [p, q] of item.rail ? [] : rails) {
      const dx = q.x - p.x, dz = q.z - p.z;
      const beam = new BoxGeometry(Math.abs(dx) || SIZES.rail, SIZES.rail, Math.abs(dz) || SIZES.rail);
      outlined(group, beam, [p.x + dx / 2, base + 3, p.z + dz / 2]).name = 'Rail';
      const count = Math.min(32, Math.ceil(Math.hypot(dx, dz) / 2));
      for (let i = 0; i <= count; i++) {
        const x = p.x + dx * i / count, z = p.z + dz * i / count;
        const key = x + ',' + z;
        if (posts.has(key)) continue;
        posts.add(key);
        outlined(group, new BoxGeometry(0.1, 3, 0.1), [x, base + 1.5, z]).name = 'Baluster';
      }
    }
    for (const piece of group.children.slice(first)) piece.userData.outside = { kind: 'balcony', floor: level, id: item.id };
  }
  if (data.walls.length === 0) return group;
  const wallTop = wallTops[level];
  const holes = level === 0 ? [] : stairs.map((s) => toRings(stairFootprint(s)));
  addSlab(group, outerArea(data.walls, wallThickness), holes, base - (level === 0 ? drop : SLAB), base);

  const start = group.children.length;
  const { solid, lines } = buildWallShell(data, heights, base);
  const walls = new Mesh(solid, [wallTop, white]);
  walls.name = 'Walls';
  group.add(walls);
  group.add(lines);
  for (const child of group.children.slice(start)) child.userData.fullWall = true;
  for (const opening of data.openings) {
    addOpeningParts(group, data.walls.find((w) => w.id === opening.wallId), opening, base, { wallTop, fillers, wallHeight: heights.get(opening.wallId), wallThickness });
  }
  return group;
}

// One flight: its side view, drawn uphill, given the width of the stairs.
function stairGeometry(stairs, base, { rise, count, heel, soffit }) {
  const points = [new Vector2(0, 0)];
  for (let i = 0; i < count; i += 1) {
    const height = ((i + 1) * rise) / count;
    points.push(new Vector2((i * STAIRS.length) / count, height), new Vector2(((i + 1) * STAIRS.length) / count, height));
  }
  points.push(new Vector2(STAIRS.length, soffit(STAIRS.length)), new Vector2(heel, 0));

  const { x, z } = UPHILL[stairs.turn];
  const [start] = stairFootprint(stairs);
  const placed = new Matrix4()
    .makeBasis(new Vector3(x, 0, z), new Vector3(0, 1, 0), new Vector3(-z, 0, x))
    .setPosition(start.x, base, start.z);
  return new ExtrudeGeometry(new Shape(points), { depth: STAIRS.width, bevelEnabled: false }).applyMatrix4(placed);
}

const stairName = (level) => level === 0 ? 'Stairs' : `Stairs ${level + 1}`;
export const isPartShown = (name, show) =>
  show === 'both' || (show === '1' && name === 'Outside') || name === `Floor ${show}` || name === stairName(Number(show) - 1);

const sameHeights = (a, b) => a && a.size === b.size && [...b].every(([id, height]) => a.get(id) === height);
const unchanged = (a, b) => a && a.length === b.length && a.every((item, i) => item === b[i]);

// Passing previous transfers ownership of reusable groups and their materials.
// The view then disposes only what remains on the old model.
export function buildHouse(house, { show = 'both', previous } = {}) {
  const model = new Group();
  const old = new Map(previous?.children.map((part) => [part.name, part]));
  const wallTops = [];
  const fillers = [];
  const levels = elevations(house);
  model.userData = { wallTops, fillers, levels, materials: house.materials };
  const allHeights = wallHeights(house);
  const drop = raisedBy(house);
  const flights = house.floors.map(() => []);
  for (const s of house.stairs) flights[s.floor].push(s);
  house.floors.forEach((data, level) => {
    const name = `Floor ${level + 1}`;
    if (!isPartShown(name, show)) return;
    const base = levels[level];
    const holes = flights[level - 1] ?? [];
    const heights = allHeights[level];
    let group = old.get(name);
    if (group?.userData.data === data && group.userData.base === base && unchanged(group.userData.holes, holes)
      && sameHeights(group.userData.heights, heights) && (level || group.userData.drop === drop)) {
      wallTops[level] = previous.userData.wallTops[level];
      delete previous.userData.wallTops[level];
    } else {
      wallTops[level] = surface(0xffffff);
      const local = [];
      group = buildFloor(data, level, holes, base, { wallTops, fillers: local, heights, drop });
      group.userData = { data, holes, base, heights, drop, fillers: local };
    }
    group.userData.level = level;
    fillers.push(...group.userData.fillers);
    model.add(group);
  });
  flights.forEach((stairs, level) => {
    const name = stairName(level);
    if ((!stairs.length && level !== 0) || !isPartShown(name, show)) return;
    let group = old.get(name);
    const profile = stairProfile(house.floors[level]);
    const base = levels[level];
    if (!unchanged(group?.userData.stairs, stairs) || group.userData.base !== base || group.userData.rise !== profile.rise) {
      group = new Group();
      group.name = name;
      group.userData = { stairs, base, rise: profile.rise };
      for (const flight of stairs) outlined(group, stairGeometry(flight, base, profile));
    }
    group.userData.level = level;
    model.add(group);
  });
  const roof = isPartShown('Roof', show) ? buildRoof(house) : null;
  if (roof) model.add(roof);
  if (isPartShown('Outside', show)) {
    const kept = old.get('Outside');
    const source = kept?.userData.source;
    const isSame = source && source.outside === house.outside && source.stairs === house.stairs && unchanged(source.floors, house.floors);
    const outside = isSame ? kept : buildOutside(house);
    if (outside) {
      outside.userData.source = house;
      model.add(outside);
    }
  }
  return model;
}

export function disposeModel(group) {
  const materials = new Set(group.userData.wallTops);
  group.traverse((object) => {
    object.geometry?.dispose();
    for (const material of [object.material].flat()) materials.add(material);
  });
  for (const material of materials) if (material && !isShared(material)) material.dispose();
}
