import { buildHouse } from '../src/model/building.js';
import { createDaylight } from '../src/daylight.js';
import * as T from 'three';

// Runs in the page that make.mjs opens. Draws a house in sunlight from one angle, in degrees.
let renderer;
window.draw = (house, { angle, up, width, height, yard }) => {
  renderer ??= new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.setClearColor(0xf4f2ec, 1);
  const scene = new T.Scene();
  const model = buildHouse(house);
  scene.add(model);
  const eye = new T.Vector3().setFromSphericalCoords(1, Math.PI / 2 - (up * Math.PI) / 180, (angle * Math.PI) / 180);
  const x = new T.Vector3(0, 1, 0).cross(eye).normalize();
  const y = eye.clone().cross(x).normalize();
  const bounds = new T.Box3();
  const seen = new T.Box3();
  const point = new T.Vector3();
  model.updateMatrixWorld(true);
  const skipped = yard ? ['grass'] : ['grass', 'path', 'leaf', 'bark'];
  model.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.userData.isOutline) return;
    const { position } = mesh.geometry.attributes;
    const counts = !skipped.includes(mesh.userData.role);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      bounds.expandByPoint(point);
      if (counts) seen.expandByPoint(new T.Vector3(point.dot(x), point.dot(y), point.dot(eye)));
    }
  });
  const centre = seen.getCenter(new T.Vector3());
  const size = seen.getSize(new T.Vector3());
  const aspect = width / height;
  const half = Math.max(size.x, size.y * aspect) * (yard ? 0.54 : 0.57);
  const target = x.clone().multiplyScalar(centre.x).addScaledVector(y, centre.y).addScaledVector(eye, centre.z);
  const camera = new T.OrthographicCamera(-half, half, half / aspect, -half / aspect, 0.1, 2000);
  camera.position.copy(target).addScaledVector(eye, 600);
  camera.lookAt(target);
  createDaylight(scene, renderer)(model, bounds, { direction: angle - 42, elevation: 47 }, camera);
  return renderer.domElement.toDataURL('image/png');
};
