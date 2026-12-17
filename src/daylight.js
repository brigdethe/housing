import {
  DirectionalLight, DoubleSide, HemisphereLight, Mesh, MeshStandardMaterial,
  PCFSoftShadowMap, PlaneGeometry, ShadowMaterial, Vector3,
} from 'three';
import { PARTS } from './materials.js';
import { makePattern, projectSurface } from './model/finishes.js';
import { glass } from './model/ink.js';

const natural = {
  wall: { finish: 'plaster', color: '#ebe1cf' },
  roof: { finish: 'slate', color: '#647180' },
  trim: { finish: 'oak', color: '#b78759' },
};

// Fixed paints for what grows and lies outside.
const GARDEN = {
  grass: { finish: 'plaster', color: '#8ba263' },
  leaf: { finish: 'plaster', color: '#6d8f52' },
  bark: { finish: 'plaster', color: '#7d6248' },
  path: { finish: 'concrete', color: '#cfc5b1' },
};

function role(mesh) {
  if (mesh.userData.role) return mesh.userData.role;
  if (mesh.material === glass) return 'glass';
  if (mesh.userData.wallId || mesh.parent.name === 'Cutout' || ['Walls', 'Cutaway', 'Gable wall'].includes(mesh.name)) return 'wall';
  return mesh.parent.name === 'Roof' ? 'roof' : 'trim';
}

// One view owns three paint swatches, a pane and at most six texture tiles.
// No materials are owned by a specific floor or retained by a cutaway.
export function createDaylight(scene, renderer) {
  const patterns = new Map();
  const surfaces = Object.fromEntries([...PARTS, ...Object.keys(GARDEN)].map((key) => [key, new MeshStandardMaterial({
    side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  })]));
  surfaces.glass = new MeshStandardMaterial({ color: 0x7095aa, roughness: 0.16, side: DoubleSide });

  function prepare(key, { finish, color }) {
    if (!patterns.has(finish)) patterns.set(finish, makePattern(finish));
    const material = surfaces[key];
    material.map = material.bumpMap = patterns.get(finish);
    material.bumpScale = finish === 'plaster' ? 0.004 : 0.036;
    material.roughness = finish === 'metal' ? 0.38 : finish === 'oak' ? 0.65 : 0.91;
    material.metalness = finish === 'metal' ? 0.32 : 0;
    material.color.set(color);
  }

  const sky = new HemisphereLight(0xe2efff, 0xffecdb);
  const sun = new DirectionalLight(0xffefd6, 2.85);
  sun.castShadow = true;
  const shadow = sun.shadow;
  shadow.mapSize.set(2048, 2048);
  shadow.bias = -0.00007;
  const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ color: 0x303949, opacity: 0.35 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;

  function light(bounds, { direction, elevation }) {
    const center = bounds.getCenter(sun.target.position);
    const radius = Math.max(5, bounds.getSize(new Vector3()).length() / 2 + 1);
    const tilt = elevation * Math.PI / 180;
    sun.position.setFromSphericalCoords(radius * 2, Math.PI / 2 - tilt, direction * Math.PI / 180).add(center);
    // Parallel rays keep the projected footprint within the caster's
    // width, but low sun needs extra depth for the far end of the shadow.
    Object.assign(shadow.camera, {
      left: -radius, right: radius, top: radius, bottom: -radius,
      near: 0.1, far: radius * (3 + 2 / Math.sin(tilt)),
    });
    shadow.camera.updateProjectionMatrix();
    shadow.normalBias = radius / 800;
    ground.position.set(center.x, bounds.min.y - 0.012, center.z);
    ground.scale.setScalar(radius * 28);
    scene.add(sun, sun.target, ground);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
  }

  const originals = new Map();
  return function draw(model, bounds, settings, camera) {
    const paint = model.userData.materials;
    for (const key of PARTS) if (settings || paint?.[key]) prepare(key, paint?.[key] ?? natural[key]);
    if (settings) for (const [key, item] of Object.entries(GARDEN)) prepare(key, item);
    sky.intensity = settings ? 1.72 : 3.4;
    scene.add(sky);
    if (settings) light(bounds, settings);
    try {
      model.traverseVisible((object) => {
        if (settings && (object.isLine || object.userData.isOutline)) {
          originals.set(object, object.material);
          object.visible = false;
        } else if (object.isMesh) {
          const key = role(object);
          if (!settings && !paint[key]) return;
          if (key !== 'glass') projectSurface(object);
          originals.set(object, object.material);
          object.material = surfaces[key];
          object.castShadow = Boolean(settings && key !== 'glass');
          object.receiveShadow = Boolean(settings);
        }
      });
      renderer.render(scene, camera);
    } finally {
      for (const [object, material] of originals) {
        object.visible = true;
        object.material = material;
        object.castShadow = object.receiveShadow = false;
      }
      originals.clear();
      scene.remove(sky, sun, sun.target, ground);
      renderer.shadowMap.enabled = false;
    }
  };
}
