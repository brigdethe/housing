import { Mesh } from 'three';
import { SIZES, unit } from '../house.js';
import { findOutlines } from '../rooms.js';
import { isStraight } from '../walls.js';
import { fromRings, planLines, raise } from './shapes.js';
import { joinWalls } from './wall-plan.js';

// Outlines run clockwise on the plan. A single edge may span several walls
// split at junctions. Match both endpoints so we never take a divider with it.
function exteriorFaces(walls) {
  const faces = [];
  for (const loop of findOutlines(walls)) {
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length];
      const along = unit(a, b);
      const ids = walls.filter((w) => isStraight(w.a, a, b) && isStraight(w.b, a, b)).map((w) => w.id);
      faces.push({ x: along.z, z: -along.x, ids });
    });
  }
  return faces;
}

// Keep one alternative shell per floor. Rejoining just the remaining walls
// closes cut ends and removes the original corner lines, including at T joints.
export function cutFloor(group, back) {
  const { data, base } = group.userData;
  if (!data?.walls.length) return;
  const faces = group.userData.faces ??= exteriorFaces(data.walls);
  if (!faces.length) return;
  // The intact wall bases normally draw the top rim of the slab.
  const rim = group.children.find((child) => child.userData.slab);
  if (rim && !group.getObjectByName('Slab rim')) {
    const { slab, from, to } = rim.userData.slab;
    const lines = planLines(slab, from, to);
    lines.name = 'Slab rim';
    group.add(lines);
  }
  let shell = group.getObjectByName('Cutaway');
  const near = (face) => face.x * back.x + face.z * back.z > 1e-8;
  if (!shell || faces.some((face) => face.hidden !== near(face))) {
    if (shell) {
      group.remove(shell);
      shell.traverse((part) => part.geometry.dispose());
    }
    const hidden = new Set();
    for (const face of faces) {
      face.hidden = near(face);
      if (face.hidden) for (const id of face.ids) hidden.add(id);
    }
    const walls = data.walls.filter((w) => !hidden.has(w.id));
    const openings = data.openings.filter((o) => !hidden.has(o.wallId));
    const { whole, cut } = joinWalls({ ...data, walls, openings });
    const top = base + (data.wallHeight ?? SIZES.wallHeight);
    shell = new Mesh(raise(fromRings(cut), base, top), group.getObjectByName('Walls').material);
    shell.name = 'Cutaway';
    shell.userData.hidden = hidden;
    shell.add(planLines(whole, base, top));
    group.add(shell);
  }
  for (const child of group.children) {
    child.visible = child !== rim && !child.userData.fullWall && !shell.userData.hidden.has(child.userData.wallId);
  }
}

// Absolute offsets keep transferred groups from accumulating a previous gap.
// Roof pieces include terraces at lower levels, all in house coordinates.
export function separateLevels(model, gap) {
  for (const part of model.children) {
    if (part.name === 'Roof') {
      for (const piece of part.children) piece.position.y = piece.userData.level * gap;
    } else part.position.y = part.userData.level * gap;
  }
}
