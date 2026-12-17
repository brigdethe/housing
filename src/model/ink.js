import { BackSide, DoubleSide, EdgesGeometry, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial } from 'three';

// Surfaces sit slightly behind their own depth so lines drawn on them stay crisp.
export const surface = (color) =>
  new MeshBasicMaterial({ color, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// Shared by every model, so disposing a model leaves them alone.
export const white = surface(0xffffff);
export const glass = surface(0xe3eef6);
export const ink = new LineBasicMaterial({ color: 0x171717 });
// What grows and lies outside has a little colour even in the sketch.
export const grass = surface(0xf0f5e9);
export const path = surface(0xf4efe4);
export const leaf = surface(0xdcebd0);
export const bark = surface(0xe7dccd);
export const leafLine = new MeshBasicMaterial({ color: 0x171717, side: BackSide });

const SHARED = new Set([white, glass, ink, grass, path, leaf, bark, leafLine]);
export const isShared = (material) => SHARED.has(material);

// Adds a surface with black edges to the group.
export function outlined(group, geometry, position = [0, 0, 0], material = white) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.add(new LineSegments(new EdgesGeometry(geometry), ink));
  group.add(mesh);
  return mesh;
}
