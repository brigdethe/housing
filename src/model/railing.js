import { BoxGeometry, BufferGeometry, EdgesGeometry, Float32BufferAttribute, LineSegments, Matrix4, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glass, ink, white } from './ink.js';

// Railings along runs from one { x, y, z } to another, which may slope. Each run stands on its
// line and has posts at its ends. All pieces of one railing share a mesh, so many of them stay
// quick to draw.

const POST_GAP = 5;
const LOOKS = {
  bars: { post: 0.16, rail: [0.14, 0.12], low: [0.08, 0.08], bar: 0.06, gap: 0.45 },
  posts: { post: 0.42, rail: [0.36, 0.24], low: [0.24, 0.18], bar: 0.15, belly: 0.26, gap: 0.75, cap: 0.54 },
  glass: { post: 0.14, rail: [0.14, 0.1] },
};
const UP = new Vector3(0, 1, 0);

// Joins shapes into one, without what only some of them have.
export function joined(geometries) {
  return mergeGeometries(geometries.map((geometry) => {
    const result = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(result.attributes)) if (!['position', 'normal'].includes(name)) result.deleteAttribute(name);
    result.clearGroups();
    return result;
  }));
}

// One mesh of several shapes, with ink on their edges.
export function inked(geometries, material, name) {
  const lines = new BufferGeometry();
  const points = geometries.flatMap((geometry) => [...new EdgesGeometry(geometry).attributes.position.array]);
  lines.setAttribute('position', new Float32BufferAttribute(points, 3));
  const mesh = new Mesh(joined(geometries), material);
  mesh.name = name;
  mesh.add(new LineSegments(lines, ink));
  return mesh;
}

const box = (width, height, depth, x, y, z, turn = 0) =>
  new BoxGeometry(width, height, depth).applyMatrix4(new Matrix4().makeRotationY(turn).setPosition(x, y, z));

// A beam between two points, upright in cross section.
function beam(from, to, [width, height]) {
  const ahead = to.clone().sub(from);
  const length = ahead.length();
  ahead.normalize();
  const side = new Vector3().crossVectors(ahead, UP).normalize();
  const middle = from.clone().add(to).multiplyScalar(0.5);
  return new BoxGeometry(length, height, width)
    .applyMatrix4(new Matrix4().makeBasis(ahead, new Vector3().crossVectors(side, ahead), side).setPosition(middle));
}

// A sheet of glass between two feet.
function paneBetween(a, b, low, high) {
  const corners = [[a, low], [b, low], [b, high], [a, high]].map(([c, y]) => [c.x, c.y + y, c.z]);
  const pane = new BufferGeometry();
  pane.setAttribute('position', new Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((n) => corners[n]), 3));
  pane.computeVertexNormals();
  return pane;
}

// Returns the meshes: the frame, and for a glass railing its panes.
export function buildRailing(runs, style, height) {
  const look = LOOKS[style];
  const solid = [];
  const panes = [];
  const posts = new Map();
  for (const [p, q] of runs) {
    const [from, to] = [new Vector3(p.x, p.y, p.z), new Vector3(q.x, q.y, q.z)];
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length < 0.2) continue;
    const turn = Math.atan2(from.z - to.z, to.x - from.x);
    const at = (along, up = 0) => {
      const point = from.clone().lerp(to, along / length);
      point.y += up;
      return point;
    };
    const sections = Math.ceil(length / POST_GAP);
    for (let i = 0; i <= sections; i += 1) {
      const { x, y, z } = at((length * i) / sections);
      const key = [x, y, z].map((value) => value.toFixed(2)).join();
      if (!posts.has(key)) posts.set(key, { x, y, z, turn });
    }
    const under = height - look.rail[1];
    const top = height - look.rail[1] / 2;
    solid.push(beam(at(0, top), at(length, top), look.rail));
    if (look.low) solid.push(beam(at(0, 0.3), at(length, 0.3), look.low));
    for (let i = 0; i < sections; i += 1) {
      const start = (length * i) / sections + look.post / 2;
      const end = (length * (i + 1)) / sections - look.post / 2;
      if (style === 'glass') {
        panes.push(paneBetween(at(start + 0.06), at(end - 0.06), 0.25, under - 0.06));
        continue;
      }
      const gaps = Math.max(1, Math.round((end - start) / look.gap));
      const tall = under - 0.3;
      for (let n = 1; n < gaps; n += 1) {
        const foot = at(start + ((end - start) * n) / gaps);
        solid.push(box(look.bar, tall, look.bar, foot.x, foot.y + 0.3 + tall / 2, foot.z, turn));
        if (look.belly) solid.push(box(look.belly, tall * 0.42, look.belly, foot.x, foot.y + 0.3 + tall * 0.36, foot.z, turn));
      }
    }
  }
  for (const { x, y, z, turn } of posts.values()) {
    solid.push(box(look.post, height, look.post, x, y + height / 2, z, turn));
    if (look.cap) solid.push(box(look.cap, 0.14, look.cap, x, y + height + 0.07, z, turn));
  }
  if (!solid.length) return [];
  const frame = inked(solid, white, 'Railing');
  return panes.length ? [frame, inked(panes, glass, 'Railing glass')] : [frame];
}
