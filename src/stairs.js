import { Plane, Vector3 } from 'three';
import { buildRoof } from './model/roof.js';
import clipping from 'polygon-clipping';
import { SIZES, UPHILL, elevations, stairFootprint, step } from './house.js';
import { cutHoles, toRings } from './model/shapes.js';
import { outerArea } from './model/wall-plan.js';
import { contains } from './rooms.js';

export function stairProfile({ wallHeight = SIZES.wallHeight }) {
  const rise = wallHeight + SIZES.slab;
  const run = SIZES.stairs.length;
  const count = Math.ceil(rise / 0.625);
  // The underside follows the pitch, trimmed flush at the starting floor.
  const heel = 0.35 * run / rise;
  const soffit = (along) => Math.max(0, (along - heel) * rise / run);
  return { rise, run, count, riser: rise / count, tread: run / count, heel, soffit };
}

function band(s, from, to) {
  const [a] = stairFootprint(s);
  const at = (along, across) => step(a, UPHILL[s.turn], along, across);
  return toRings([at(from, 0), at(to, 0), at(to, SIZES.stairs.width), at(from, SIZES.stairs.width)]);
}

// Only the final tread can reach the next flight's flat heel.
export function stairContact(floors, lower, upper) {
  const { run, tread } = stairProfile(floors[lower.floor]);
  const { heel } = stairProfile(floors[upper.floor]);
  return clipping.intersection(band(lower, run - tread, run), band(upper, 0, heel));
}

const covers = (areas, point) => areas.some((polygon) =>
  polygon.reduce((inside, ring) => inside !== contains(ring.map(([x, z]) => ({ x, z })), point), false));

// Roof meshes use unindexed triangles in model space. Project only the
// undersides above this floor, preserving the actual planes of sloped faces.
function measureRoof(house, above, measure) {
  const roof = buildRoof(house);
  roof?.traverse(({ isMesh, geometry }) => {
    if (isMesh) {
      const vertices = geometry.attributes.position;
      for (let i = 0; i < vertices.count; i += 3) {
        const tri = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(vertices, i + j));
        if (tri.every((p) => p.y <= above)) continue;
        const { normal, constant } = new Plane().setFromCoplanarPoints(...tri);
        if (normal.y >= -1e-6) continue;
        measure([toRings(tri)], (x, z) => -(normal.x * x + normal.z * z + constant) / normal.y);
      }
    }
    geometry?.dispose();
  });
}

export function stairMetrics(house, stairs) {
  const { floor } = stairs;
  const { rise, run, count, riser, tread } = stairProfile(house.floors[floor]);
  const levels = elevations(house);
  const centers = Array(count).fill(Infinity);
  let headroom = Infinity;
  const uphill = UPHILL[stairs.turn];
  const samples = centers.map((_, i) => ({
    area: band(stairs, i * tread, (i + 1) * tread),
    center: step(stairs, uphill, (i + 0.5) * tread - run / 2, 0),
    top: levels[floor] + (i + 1) * riser,
  }));
  function measure(areas, bottom) {
    if (!areas.length) return;
    samples.forEach(({ area, center, top }, i) => {
      if (covers(areas, center)) centers[i] = Math.min(centers[i], bottom(center.x, center.z) - top);
      // An affine slope trimmed at zero is lowest at a downhill vertex.
      for (const [ring] of clipping.intersection(area, areas)) {
        for (const [x, z] of ring) headroom = Math.min(headroom, bottom(x, z) - top);
      }
    });
  }
  for (let i = floor + 1; i < house.floors.length; i++) {
    if (levels[i] - SIZES.slab - levels[floor + 1] > headroom) break;
    const data = house.floors[i];
    const incoming = house.stairs.filter((s) => s.floor === i - 1);
    const holes = incoming.map((s) => toRings(stairFootprint(s)));
    measure(cutHoles(outerArea(data.walls, data.wallThickness), holes), () => levels[i] - SIZES.slab);
    const { soffit } = stairProfile(data);
    for (const other of house.stairs.filter((s) => s.floor === i)) {
      const [a] = stairFootprint(other);
      const way = UPHILL[other.turn];
      measure([toRings(stairFootprint(other))], (x, z) =>
        levels[i] + soffit((x - a.x) * way.x + (z - a.z) * way.z));
    }
  }
  measureRoof(house, levels[floor + 1], measure);
  return { rise, run, count, riser, tread, centers, headroom, low: headroom < 6 + 8 / 12 };
}
