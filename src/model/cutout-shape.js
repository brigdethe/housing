import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, ShapeGeometry, Vector2 } from 'three';

// The shapes of holes in walls. They are drawn flat: x runs along the wall from the hole's
// middle and y up from the floor.

// Pieces of a full circle.
const ROUND = 48;

// An ellipse from one angle to another, both in quarter turns, anticlockwise from the right.
const curve = (centre, across, up, from, to) => Array.from({ length: (Math.abs(to - from) * ROUND) / 4 + 1 }, (_, i) => {
  const angle = ((from + (Math.sign(to - from) * i * 4) / ROUND) * Math.PI) / 2;
  return new Vector2(across * Math.cos(angle), centre + up * Math.sin(angle));
});

// Where the round part of a hole starts and how far it rises. A wide, low arch is flatter.
function roundPart({ type, width, height, sill }) {
  const rise = type === 'circle' ? height / 2 : type === 'arch' ? Math.min(width / 2, height) : 0;
  return { rise, centre: sill + height - rise };
}

// The edge of a hole, anticlockwise from its bottom right corner.
export function cutoutOutline(cutout) {
  const { type, width, height, sill } = cutout;
  const { rise, centre } = roundPart(cutout);
  const half = width / 2;
  if (type === 'circle') return curve(centre, half, rise, 0, 4).slice(0, -1);
  const corners = [new Vector2(-half, sill), new Vector2(half, sill)];
  if (type === 'rectangle') return [...corners, new Vector2(half, sill + height), new Vector2(-half, sill + height)];
  const top = curve(centre, half, rise, 0, 2);
  // Where the arch is all round, it starts at the corners themselves.
  return centre - sill > 1e-6 ? [...corners, ...top] : top;
}

export const cutoutFace = (cutout) => new ShapeGeometry(new Shape(cutoutOutline(cutout)));

// The wall between a round hole and the rectangle round it, as one solid for each corner.
export function cutoutCorners(cutout, thickness) {
  const { type, width, height, sill } = cutout;
  const { rise, centre } = roundPart(cutout);
  if (rise === 0) return [];
  const half = width / 2;
  const corner = (from, x, y) => new Shape([...curve(centre, half, rise, from, from + 1), new Vector2(x, y)]);
  const shapes = [corner(0, half, sill + height), corner(1, -half, sill + height)];
  if (type === 'circle') shapes.push(corner(2, -half, sill), corner(3, half, sill));
  return shapes.map((shape) => new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false }).translate(0, 0, -thickness / 2));
}

// Lines round a hole on both faces of the wall, and through the wall at its corners. A hole
// that reaches the floor has no line there.
export function cutoutLines(cutout, thickness) {
  const outline = cutoutOutline(cutout);
  const points = [];
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    if (Math.max(p.y, q.y) > 1e-6) for (const z of [-thickness / 2, thickness / 2]) points.push(p.x, p.y, z, q.x, q.y, z);
    const before = outline.at(i - 1);
    const turn = Math.abs(new Vector2(p.x - before.x, p.y - before.y).cross(new Vector2(q.x - p.x, q.y - p.y)))
      / (p.distanceTo(before) * q.distanceTo(p));
    if (turn > 0.5) points.push(p.x, p.y, -thickness / 2, p.x, p.y, thickness / 2);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
}
