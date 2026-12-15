import { Box3, Raycaster, Vector3 } from 'three';

export const top = (object) => new Box3().setFromObject(object).max.y;
export const bottom = (object) => new Box3().setFromObject(object).min.y;

// The first surface a ray meets, as a Three.js intersection, or undefined. Lines are ignored.
export function firstHit(model, origin, direction) {
  model.updateMatrixWorld(true);
  const ray = new Raycaster(new Vector3(...origin), new Vector3(...direction).normalize());
  return ray.intersectObject(model, true).find((hit) => hit.object.isMesh);
}

export function named(model, name) {
  const found = [];
  model.traverse((object) => {
    if (object.name === name) found.push(object);
  });
  return found;
}

// Whether the object, or a group it belongs to, has this name.
export function isPartOf(object, name) {
  for (let part = object; part; part = part.parent) if (part.name === name) return true;
  return false;
}
