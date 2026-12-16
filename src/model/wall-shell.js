import { BufferGeometry, Float32BufferAttribute, LineSegments } from 'three';
import { ceilingOf } from '../heights.js';
import { ink } from './ink.js';
import { combine, cutHoles, fromRings, planLines, raise, steppedLines } from './shapes.js';
import { joinWalls } from './wall-plan.js';

// The plan areas of a floor's walls by height, from the lowest up. `whole` and `cut` are the
// walls that reach at least `to`, and `top` is where they end there. `heights` maps wall ids.
export function wallBands(data, heights) {
  const heightOf = (wall) => heights?.get(wall.id) ?? ceilingOf(data);
  const found = data.walls.length ? data.walls.map(heightOf) : [ceilingOf(data)];
  const levels = [...new Set(found)].sort((p, q) => p - q);
  const bands = levels.map((to, i) => {
    const walls = data.walls.filter((wall) => heightOf(wall) >= to);
    const ids = new Set(walls.map(({ id }) => id));
    const openings = data.openings.filter(({ wallId }) => ids.has(wallId));
    return { from: levels[i - 1] ?? 0, to, ...joinWalls({ ...data, walls, openings }) };
  });
  for (const [i, band] of bands.entries()) {
    if (i > 0) {
      // The end of a taller wall may not reach past the corner below it.
      for (const key of ['whole', 'cut']) {
        try {
          band[key] = combine('intersection', band[key], bands[i - 1][key]);
        } catch { /* It only shows as a small step. */ }
      }
    }
  }
  bands.forEach((band, i) => { band.top = i + 1 < bands.length ? cutHoles(band.whole, [bands[i + 1].whole]) : band.whole; });
  return bands;
}

function merged(geometries) {
  if (geometries.length === 1) return geometries[0];
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal']) {
    geometry.setAttribute(name, new Float32BufferAttribute(geometries.flatMap((part) => [...part.attributes[name].array]), 3));
  }
  let start = 0;
  for (const part of geometries) {
    for (const group of part.groups) geometry.addGroup(start + group.start, group.count, group.materialIndex);
    start += part.attributes.position.count;
    part.dispose();
  }
  return geometry;
}

// One solid for all walls, and its lines. Corners run up through every band they share, so
// flush faces have no seams.
export function buildWallShell(data, heights, base) {
  const bands = wallBands(data, heights);
  const solid = merged(bands.map(({ cut, from, to }) => raise(fromRings(cut), base + from, base + to)));
  if (bands.length === 1) return { solid, lines: planLines(bands[0].whole, base, base + bands[0].to) };
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(steppedLines(bands, base), 3));
  return { solid, lines: new LineSegments(geometry, ink) };
}
