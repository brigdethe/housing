import { CanvasTexture, Float32BufferAttribute, RepeatWrapping, Vector3 } from 'three';

// Eight feet per repeat. Project along the eave (or wall) and uphill.
// Use the original model coordinates so exploded levels retain their grain.
export function projectSurface(mesh) {
  const geometry = mesh.geometry;
  if (geometry.userData.projected) return;
  const { position, normal } = geometry.attributes;
  mesh.updateMatrix();
  const point = new Vector3(), n = new Vector3(), along = new Vector3(), up = new Vector3();
  const uv = [];
  for (let i = 0; i < position.count; ++i) {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix);
    n.fromBufferAttribute(normal, i).transformDirection(mesh.matrix);
    if (Math.abs(n.y) > 0.99999) uv.push(point.x / 8, point.z / 8);
    else {
      along.set(n.z, 0, -n.x).normalize();
      up.crossVectors(n, along);
      uv.push(point.dot(along) / 8, point.dot(up) / 8);
    }
  }
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.userData.projected = true;
}

// A linear grayscale map tinted by the chosen paint. Mipmaps soften the
// joints at a distance. Each pattern doubles as its own relief map.
export function makePattern(finish) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  let seed = 163;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const paint = (v) => { ctx.fillStyle = 'rgb(' + [v, v, v].join(',') + ')'; };
  paint(249);
  ctx.fillRect(0, 0, 512, 512);
  const tile = {
    brick: [64, 16, 2], slate: [64, 32, 2], concrete: [256, 128, 1],
    oak: [512, 32, 1], metal: [128, 512, 3],
  }[finish];
  if (tile) {
    const [width, height, joint] = tile;
    paint(finish === 'brick' ? 255 : 72);
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += height) {
      const stagger = ['brick', 'slate'].includes(finish) && y % (2 * height);
      for (let x = stagger ? -width / 2 : 0; x < 512; x += width) {
        paint(finish === 'brick' ? 133 + random() * 62 : 199 + random() * 51);
        ctx.fillRect(x + joint, y + (finish === 'metal' ? 0 : joint), width - joint, finish === 'metal' ? height : height - joint);
        if (finish === 'oak') {
          for (let i = 0; i < 110; ++i) {
            paint(143 + random() * 110);
            ctx.fillRect(random() * width, y + random() * height, random() * 140, random());
          }
        }
      }
    }
  }
  const image = ctx.getImageData(0, 0, 512, 512);
  const grain = finish === 'metal' ? 5 : finish === 'concrete' ? 76 : 38;
  for (let i = 0; i < image.data.length; i += 4) {
    const tone = image.data[i] + (random() - 0.5) * grain;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = tone;
  }
  ctx.putImageData(image, 0, 0);
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = 4;
  return map;
}
