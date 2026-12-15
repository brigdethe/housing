import { ExtrudeGeometry, Group, Matrix4, Mesh, Shape, Vector2, Vector3 } from 'three';
import { SIZES } from '../house.js';
import { isShared, outlined, surface, white } from './ink.js';
import { addOpeningParts } from './openings.js';
import { buildRoof } from './roof.js';
import { cutHoles, edgesOf, fromRings, planLines, raise, step, toRings } from './shapes.js';
import { joinWalls, outerArea } from './wall-plan.js';

export { fromRings, raise, toRings };

// Turns house data into shapes. Plan x is world x, plan z is world z and height is y.
// Plan areas are polygon-clipping data, as described in shapes.js.

const { wallHeight: WALL, slab: SLAB, stairs: STAIRS } = SIZES;
const GROUND = 0.5;
const UPPER = WALL + SLAB;
export const STEPS = 16;

function addSlab(group, area, holes, from, to) {
  const slab = cutHoles(area, holes);
  if (slab.length === 0) return;
  group.add(new Mesh(raise(fromRings(slab), from, to), white));
  // The walls standing on the edge already draw the line there.
  group.add(planLines(slab, from, to, { drawn: edgesOf(area) }));
}

function buildFloor(data, level, stairs, shared) {
  const group = new Group();
  group.name = `Floor ${level + 1}`;
  if (data.walls.length === 0) return group;

  const base = level * UPPER;
  const holes = level === 0 ? [] : stairs.map((s) => toRings(stairFootprint(s)));
  addSlab(group, outerArea(data.walls), holes, base - (level === 0 ? GROUND : SLAB), base);

  const { whole, cut } = joinWalls(data);
  const walls = new Mesh(raise(fromRings(cut), base, base + WALL), [shared.wallTop, white]);
  walls.name = 'Walls';
  group.add(walls);
  group.add(planLines(whole, base, base + WALL));
  for (const opening of data.openings) {
    addOpeningParts(group, data.walls.find((w) => w.id === opening.wallId), opening, base, shared);
  }
  return group;
}

// The uphill direction on the plan for each quarter turn.
const UPHILL = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }];

// The corners of a flight on the plan, clockwise from the bottom step's left.
export function stairFootprint(stairs) {
  const [long, wide] = [STAIRS.length / 2, STAIRS.width / 2];
  return [[-long, -wide], [long, -wide], [long, wide], [-long, wide]].map(([ahead, aside]) =>
    step(stairs, UPHILL[stairs.turn], ahead, aside));
}

// One solid flight: its side view, drawn uphill, given the width of the stairs.
function stairGeometry(stairs) {
  const points = [new Vector2(0, 0)];
  for (let i = 0; i < STEPS; i += 1) {
    const height = ((i + 1) * UPPER) / STEPS;
    points.push(new Vector2((i * STAIRS.length) / STEPS, height), new Vector2(((i + 1) * STAIRS.length) / STEPS, height));
  }
  points.push(new Vector2(STAIRS.length, 0));

  const { x, z } = UPHILL[stairs.turn];
  const [start] = stairFootprint(stairs);
  const placed = new Matrix4()
    .makeBasis(new Vector3(x, 0, z), new Vector3(0, 1, 0), new Vector3(-z, 0, x))
    .setPosition(start.x, 0, start.z);
  return new ExtrudeGeometry(new Shape(points), { depth: STAIRS.width, bevelEnabled: false }).applyMatrix4(placed);
}

// `show` is '1', '2' or 'both'. The view recolours userData.wallTop and, when flat, shows
// only the parts named Walls.
export function buildHouse(house, { show = 'both' } = {}) {
  const model = new Group();
  model.userData = { wallTop: surface(0xffffff), fillers: [] };
  house.floors.forEach((data, level) => {
    if (show === 'both' || show === `${level + 1}`) model.add(buildFloor(data, level, house.stairs, model.userData));
  });
  if (show !== '2') {
    const flights = new Group();
    flights.name = 'Stairs';
    for (const stairs of house.stairs) outlined(flights, stairGeometry(stairs));
    model.add(flights);
  }
  const roof = show === 'both' ? buildRoof(house) : null;
  if (roof) model.add(roof);
  return model;
}

export function disposeModel(group) {
  const materials = new Set([group.userData.wallTop]);
  group.traverse((object) => {
    object.geometry?.dispose();
    for (const material of [object.material].flat()) materials.add(material);
  });
  for (const material of materials) if (material && !isShared(material)) material.dispose();
}
