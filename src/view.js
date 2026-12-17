import { createDaylight } from './daylight.js';
import { HOLE_LAYER } from './model/openings.js';
import { fromRings, raise } from './model/shapes.js';
import {
  Box3, Color, Group, HalfFloatType, Mesh, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, Raycaster, SRGBColorSpace, Scene, Vector2, Vector3, WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { cutFloor, separateLevels } from './model/inspection.js';
import { LIMITS } from './house.js';
import { disposeModel, isPartShown } from './model/building.js';
import { disposePlanMarks } from './plan-marks.js';

// One scene and one camera show both the flat drawing and the 3D house. `lift` runs from
// 0 (flat, seen from straight above) to 1 (3D).
//
// A framing says what is in the middle of the canvas and how large it is: a point in feet
// and `scale`, in pixels per foot. There is one for each end of the lift, and the view in
// between is a mix of both. A pose, from liftPose, says which way the camera looks.

const DEGREE = Math.PI / 180;
export const START = { azimuth: -32 * DEGREE, polar: 55 * DEGREE };
const STEEPEST = 5 * DEGREE;
const LOWEST = 88 * DEGREE;
const TURN_PER_PIXEL = 0.4 * DEGREE;

const LIFT_MS = 700;
// By this lift the drawing has given way to the house. The wall tops turn white on the way.
const FADE = 0.25;
// How light the top of a wall starts: on the floor being drawn, on Floor 1 as its guide and on
// Floor 2, which doesn't show in the drawing of Floor 1.
const [INK, GUIDE, HIDDEN] = [0x17 / 255, 0xd9 / 255, 1];

const LARGEST_SCALE = 200;
const LARGEST_FIT = 60;
// Zooming out goes to this scale, or to a third of the fitted size for larger houses.
const SMALLEST_SCALE = 4;
// Flat, at least this much of the house stays on the canvas, in pixels.
const KEEP = 72;
// Overshoots up to this many pixels are rounding, left by a view resting at its limit.
const OUTSIDE = 0.5;
// What an empty canvas shows, in feet.
const EMPTY = new Box3(new Vector3(-20, 0, -14), new Vector3(20, 0, 14));

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (from, to, t) => from + (to - from) * t;
const smooth = (t) => t * t * (3 - 2 * t);

// Slow at both ends.
export const easeLift = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

// Adding 0 turns -0 into 0.
export const liftPose = (t, { azimuth, polar }) => ({
  azimuth: azimuth * t + 0,
  polar: polar * t,
  heightScale: Math.max(t, 0.001),
});

// The directions that point right, up and towards the viewer.
function axesOf({ azimuth, polar }) {
  const [sinA, cosA, sinP, cosP] = [Math.sin(azimuth), Math.cos(azimuth), Math.sin(polar), Math.cos(polar)];
  return {
    right: { x: cosA, y: 0, z: -sinA },
    up: { x: -cosP * sinA, y: sinP, z: -cosP * cosA },
    back: { x: sinP * sinA, y: cosP, z: sinP * cosA },
  };
}
const dot = (p, q) => p.x * q.x + p.y * q.y + p.z * q.z;

// The framing with its middle moved by some screen pixels: right and down are positive.
function shifted(framing, pose, dx, dy) {
  const { right, up } = axesOf(pose);
  const [ahead, above] = [dx / framing.scale, -dy / framing.scale];
  const moved = (axis) => framing[axis] + right[axis] * ahead + up[axis] * above;
  return { x: moved('x'), y: moved('y'), z: moved('z'), scale: framing.scale };
}

// Where a point lands on the canvas, in pixels from its top left corner.
export function project(point, framing, pose, { width, height }) {
  const { right, up } = axesOf(pose);
  const away = { x: point.x - framing.x, y: point.y - framing.y, z: point.z - framing.z };
  return { x: width / 2 + dot(away, right) * framing.scale, y: height / 2 - dot(away, up) * framing.scale };
}

// The point of the ground under a point of the canvas.
export function planAt({ x, y }, framing, pose, { width, height }) {
  const { back } = axesOf(pose);
  const point = shifted(framing, pose, x - width / 2, y - height / 2);
  const along = point.y / back.y;
  return { x: point.x - back.x * along, z: point.z - back.z * along };
}

function cornersOf({ min, max }, { heightScale }) {
  return [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) =>
    [min.z, max.z].map((z) => ({ x, y: y * heightScale, z }))));
}

// The rectangle a box covers on the canvas.
function screenBounds(box, framing, pose, size) {
  const points = cornersOf(box, pose).map((corner) => project(corner, framing, pose, size));
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

// The framing that shows all of a box, clear of the controls along the bottom.
export function fitFraming(box, pose, size, extra = 0) {
  const side = size.width < 720 ? 32 : 72;
  // Keep the fitted plan between the compact controls, including the two-row phone palette.
  const [top, bottom] = size.width < 375 ? [104, 128]
    : size.width < 511 || (size.width < 630 && size.height > 460) ? [58, 102]
    : size.height <= 460 ? [54, 54] : [56, 68];
  // `extra` pixels at the bottom are taken by a panel.
  const low = Math.min(bottom + extra, size.height * 0.5);
  const centre = middleOf(box, pose);
  const at = screenBounds(box, { ...centre, scale: 1 }, pose, size);
  const scale = Math.min(
    LARGEST_FIT,
    Math.max(1, size.width - 2 * side) / Math.max(at.right - at.left, 1),
    Math.max(1, size.height - top - low) / Math.max(at.bottom - at.top, 1),
  );
  return shifted({ ...centre, scale }, pose, 0, (low - top) / 2);
}

const middleOf = ({ min, max }, { heightScale }) => ({
  x: (min.x + max.x) / 2,
  y: ((min.y + max.y) / 2) * heightScale,
  z: (min.z + max.z) / 2,
});

// The framing at any lift, between one for each end. The scale changes at an even rate. The
// middle of the house crosses the canvas in step with it, as if zooming round a fixed
// point, so a part of the house that shows at both ends shows all the way.
export function framingAt(t, { flat, solid }, box, angles, size) {
  if (t === 0) return flat;
  if (t === 1) return solid;
  const ends = [[flat, liftPose(0, angles)], [solid, liftPose(1, angles)]].map(([framing, pose]) => {
    const { left, right, top, bottom } = screenBounds(box, framing, pose, size);
    const { x, y } = project(middleOf(box, pose), framing, pose, size);
    return { x: x - size.width / 2, y: y - size.height / 2, width: right - left, height: bottom - top };
  });
  const ratio = solid.scale / flat.scale;
  const part = Math.abs(ratio - 1) < 1e-6 ? t : (ratio ** t - 1) / (ratio - 1);
  const between = (key, at) => mix(ends[0][key], ends[1][key], at);

  // Half lifted, a turned house takes more room than at either end, so it is made smaller
  // to keep it clear of the edges. This has no effect at the ends.
  const pose = liftPose(t, angles);
  const middle = { ...middleOf(box, pose), scale: flat.scale * ratio ** t };
  const { left, right, top, bottom } = screenBounds(box, middle, pose, size);
  const excess = Math.max(1, (right - left) / Math.max(between('width', t), 1), (bottom - top) / Math.max(between('height', t), 1));
  return shifted({ ...middle, scale: middle.scale / excess }, pose, -between('x', part), -between('y', part));
}

function scaleLimits(box, pose, size) {
  const smallest = Math.min(SMALLEST_SCALE, fitFraming(box, pose, size).scale / 3);
  const paperMinimum = pose.polar === 0 ? Math.max(size.width, size.height) / (2 * LIMITS.reach) : 0;
  return [Math.max(smallest, paperMinimum), LARGEST_SCALE];
}

// How many pixels a framing has to move by to keep some of the house on the canvas.
function overshoot(framing, box, pose, size) {
  const { left, right, top, bottom } = screenBounds(box, framing, pose, size);
  // A turned house leaves the corners of its bounds empty, so in 3D its middle has to stay.
  const keep = (length, room) => Math.min(length, mix(KEEP, Math.min(length, room) / 2, pose.heightScale));
  const [keepX, keepY] = [keep(right - left, size.width), keep(bottom - top, size.height)];
  return {
    x: Math.min(0, right - keepX) + Math.max(0, left + keepX - size.width),
    y: Math.min(0, bottom - keepY) + Math.max(0, top + keepY - size.height),
  };
}

// The nearest framing that keeps some of the house on the canvas. An edit can leave the view
// outside its limits. `allowed` is the scale and overshoot it had, and may keep, so it only
// ever comes back as far as someone moves it.
function withinReach(framing, box, pose, size, allowed = { scale: null, x: 0, y: 0 }) {
  const [smallest, largest] = scaleLimits(box, pose, size);
  const scale = clamp(framing.scale, Math.min(smallest, allowed.scale ?? smallest), Math.max(largest, allowed.scale ?? largest));
  const { x, y } = overshoot({ ...framing, scale }, box, pose, size);
  const excess = (value, spare) => value - clamp(value, Math.min(0, spare), Math.max(0, spare));
  const [dx, dy] = [excess(x, allowed.x), excess(y, allowed.y)];
  return dx === 0 && dy === 0 ? { ...framing, scale } : shifted({ ...framing, scale }, pose, dx, dy);
}

// Every point of the paper on the canvas can be drawn on and saved.
function withinPaper(framing, { width, height }) {
  const [reachX, reachZ] = [width, height].map((pixels) => LIMITS.reach - pixels / 2 / framing.scale);
  return { ...framing, x: clamp(framing.x, -reachX, reachX), z: clamp(framing.z, -reachZ, reachZ) };
}

const wrapped = (angle) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));

// Returns null when the browser can't draw 3D graphics. `onLift` runs when the lift changes, or
// where it is going. `onTurn` runs when someone turns the house, `onDraw` after each redraw,
// and `onContext` when the browser takes the graphics away (false) or gives them back (true).
export function createView(mount, { onLift, onTurn, onDraw, onContext } = {}) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
  if (!context) return null;
  mount.append(canvas);

  const renderer = new WebGLRenderer({ canvas, context });
  renderer.autoClear = false;
  const scene = new Scene();
  const daylight = createDaylight(scene, renderer);
  let sun = null;
  const stage = new Group();
  scene.add(stage);
  const camera = new OrthographicCamera();
  camera.rotation.order = 'YXZ';
  const eyes = new PerspectiveCamera(68, 1, 0.06, 5000);
  let walk = null, walkBounds = null, orbitSize = null;

  // While the house fades in, it is drawn here first and then laid over the drawing.
  const layer = new WebGLRenderTarget(1, 1, { samples: 4, type: HalfFloatType });
  const cover = new FullScreenQuad(new MeshBasicMaterial({ map: layer.texture, transparent: true, depthTest: false, depthWrite: false }));

  let model = null;
  let marks = null;
  let preview = null;
  let marker = null;
  // The walls picked in 3D, and their floor.
  let highlight = null;
  const tint = new MeshBasicMaterial({ color: 0x147ccc, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false });
  // The floor that is drawn flat, and what shows in 3D: '1', '2' or 'both'.
  let floor = 0;
  let shown = 'both';
  let gap = 0;
  let cutaway = false;
  let bounds = null;
  // The house with what stands round it, and all of that with the grass.
  let site = null;
  let reach = null;
  let lift = 0;
  let angles = START;
  let flat = null;
  let solid = null;
  let solidTracksFit = true;
  let isSolidStale = true;
  let animation = null;
  let request = 0;
  let isWarm = false;

  const sizeNow = () => {
    const { width, height } = canvas.getBoundingClientRect();
    return { width: Math.max(1, width), height: Math.max(1, height) };
  };
  const poseNow = () => liftPose(lift, angles);
  let swatchPanel=null;
  function framingNow() {
    const [box, size] = [site ?? EMPTY, sizeNow()];
    const framing = framingAt(lift, { flat, solid }, box, angles, size);
    if (lift===1 && swatchPanel && !walk) {
      const side = size.width>=901 || size.height<=460;
      const rect = swatchPanel.getBoundingClientRect();
      const top = size.width < 375 ? 104 : 58;
      const x = side ? rect.right+12 : 0, y=side ? size.height-66 : rect.top-12;
      const pose = poseNow(), center=middleOf(box,pose);
      const range=screenBounds(box,{...center,scale:1},pose,size);
      const scale=Math.min(framing.scale,(size.width-x-34)/(range.right-range.left),Math.max(96,y-top)/(range.bottom-range.top));
      return shifted({...center,scale},pose,-x/2,(size.height-y-top)/2);
    }
    if (lift === 0 || lift === 1) return framing;
    const [from, to] = allowances();
    const allowed = {
      scale: from.scale * (to.scale / from.scale) ** lift, x: mix(from.x, to.x, lift), y: mix(from.y, to.y, lift),
    };
    return withinReach(framing, box, poseNow(), size, allowed);
  }
  const fitted = (t, box = site ?? bounds) => fitFraming(box ?? EMPTY, liftPose(t, angles), sizeNow());

  // How far each end of the lift is outside its limits already.
  function allowances() {
    const [size, box] = [sizeNow(), site ?? EMPTY];
    return [flat, solid].map((framing, end) =>
      ({ scale: framing.scale, ...overshoot(framing, box, liftPose(end, angles), size) }));
  }

  function limitFramings([ofFlat, ofSolid] = []) {
    const [size, box] = [sizeNow(), site ?? EMPTY];
    flat = withinPaper(withinReach(flat, box, liftPose(0, angles), size, ofFlat), size);
    solid = withinReach(solid, box, liftPose(1, angles), size, ofSolid);
  }

  // Changes whichever framings show right now: one at either end of the lift, both between.
  // Each changes as it would on its own, and the view between them follows.
  // `allow` can turn what was allowed before the change into what is allowed after it.
  function reframe(change, allow = (before) => before) {
    const before = allowances();
    if (lift < 1) flat = change(flat, liftPose(0, angles));
    if (lift > 0) {
      solid = change(solid, liftPose(1, angles));
      solidTracksFit = false;
    }
    limitFramings(allow(before));
    render();
  }

  // A zoom stays round its point. Where the house was already off the canvas, that can put it
  // further off, so whatever the zoom gives is allowed there.
  function allowZoom(before) {
    const after = allowances();
    const pick = (end, axis) => (Math.abs(before[end][axis]) > OUTSIDE ? after : before)[end][axis];
    return before.map(({ scale }, end) => ({ scale, x: pick(end, 'x'), y: pick(end, 'y') }));
  }

  function moveLift(to) {
    if (to === lift) return;
    // A full turn looks the same at both ends, but would spin the house on the way down.
    if (lift === 0 || lift === 1) angles = { ...angles, azimuth: wrapped(angles.azimuth) };
    if (lift === 0 && isSolidStale) {
      solid = fitted(1);
      solidTracksFit = true;
      isSolidStale = false;
    }
    lift = to;
    onLift?.(lift);
    render();
  }

  function matchSize() {
    const { width, height } = sizeNow();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const [pixelsX, pixelsY] = [Math.floor(width * ratio), Math.floor(height * ratio)];
    if (canvas.width === pixelsX && canvas.height === pixelsY && renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    layer.setSize(pixelsX, pixelsY);
  }

  function placeCamera() {
    const [{ width, height }, pose, framing] = [sizeNow(), poseNow(), framingNow()];
    const { back } = axesOf(pose);
    const [halfX, halfY] = [width / 2 / framing.scale, height / 2 / framing.scale];
    const far = cornersOf(reach ?? bounds ?? EMPTY, pose)
      .map(({ x, y, z }) => Math.hypot(x - framing.x, y - framing.y, z - framing.z));
    const depth = Math.max(Math.hypot(halfX, halfY), ...far) + 10;
    Object.assign(camera, { left: -halfX, right: halfX, top: halfY, bottom: -halfY, near: 0, far: 2 * depth });
    camera.updateProjectionMatrix();
    camera.rotation.set(pose.polar - Math.PI / 2, pose.azimuth, 0);
    camera.position.set(framing.x + back.x * depth, framing.y + back.y * depth, framing.z + back.z * depth);
    stage.scale.y = pose.heightScale;
    const drawingY = (model?.userData.levels[floor] ?? 0) * pose.heightScale;
    if (marks) marks.position.y = drawingY;
    if (preview) preview.position.y = drawingY;
  }

  function renderScene(isDrawing, target = null) {
    if (marks) marks.visible = isDrawing;
    if (preview) preview.visible = isDrawing;
    const back = !walk && cutaway && lift === 1 ? axesOf(angles).back : null;
    // The walls that the cutaway hides take what hangs on them along.
    const hidden = new Map();
    for (const part of model?.children ?? []) {
      if (part.name === 'Outside') {
        part.visible = !isDrawing;
        for (const piece of part.children) {
          const { level, hostId } = piece.userData;
          piece.visible = (Boolean(walk) || shown === 'both' || Number(shown) === level + 1) && !hidden.get(level)?.has(hostId);
        }
        continue;
      }
      part.visible = isDrawing ? part.name === `Floor ${floor + 1}` : Boolean(walk) || isPartShown(part.name, shown);
      if (back && part.name === 'Roof') part.visible = false;
      for (const child of part.children) {
        if (child.name === 'Door') {
          for (const item of child.children) item.visible = !walk || item.name === 'Frame';
        }
        child.visible = isDrawing ? child.name === 'Walls' && !marks?.userData.hasWalls : child.name !== 'Cutaway' && child.name !== 'Slab rim';
      }
      if (back && part.visible) {
        cutFloor(part, back);
        hidden.set(part.userData.level, part.getObjectByName('Cutaway')?.userData.hidden);
      }
    }
    // WebGL restoration resets the clear color too.
    const full = !isDrawing && lift === 1 && bounds;
    renderer.setClearColor(full && sun ? 0xeeeae2 : 0xffffff, 1);
    renderer.setRenderTarget(target);
    renderer.clear();
    const active = walk ? eyes : camera;
    if (full && (sun || model.userData.materials)) {
      daylight(model, walkBounds ?? site ?? bounds, sun, active);
    } else renderer.render(scene, active);
    renderer.setRenderTarget(null);
  }

  // What a house takes up in 3D: the building, then with the parts outside, then with the grass.
  function boxOf(group, isWhole) {
    const [building, outside, all] = [new Box3(), new Box3(), new Box3()];
    for (const part of group.children) {
      if (part.name === 'Outside') {
        for (const piece of part.children) {
          if (!isWhole && shown !== 'both' && Number(shown) !== piece.userData.level + 1) continue;
          (piece.name === 'Grass' ? all : outside).expandByObject(piece);
        }
        continue;
      }
      if (!isWhole && group.userData.wallTops.length > 2 && !isPartShown(part.name, shown)) continue;
      // A square cut end may extend past a mitred corner. Keep the
      // original envelope so turning a cutaway never changes normal fit.
      for (const child of part.children) {
        if (child.name !== 'Cutaway' && child.name !== 'Slab rim') building.expandByObject(child);
      }
    }
    const whole = building.clone().union(outside);
    // Bushes reach a little into the ground, which stays where the house stands.
    if (!building.isEmpty() && !whole.isEmpty()) whole.min.y = building.min.y;
    return { building, site: whole, all: all.union(whole) };
  }

  function clearHighlight() {
    if (!highlight) return;
    stage.remove(highlight.group);
    highlight.group.traverse((part) => part.geometry?.dispose());
    highlight = null;
  }

  function draw() {
    matchSize();
    if (highlight) highlight.group.position.y = highlight.floor * gap;
    if (walk) {
      const { width, height } = sizeNow();
      eyes.aspect = width / height;
      eyes.fov = Math.min(88, 68 / Math.min(1, eyes.aspect));
      eyes.updateProjectionMatrix();
      eyes.rotation.set(walk.pitch, -walk.yaw, 0, 'YXZ');
      eyes.position.set(walk.x, walk.y + 5.35, walk.z);
      stage.scale.y = 1;
    } else placeCamera();
    const risen = smooth(Math.min(1, lift / FADE));
    model?.userData.wallTops.forEach((top, level) => {
      const grey = mix(level === floor ? INK : level < floor ? GUIDE : HIDDEN, 1, risen);
      top.color.copy(new Color().setRGB(grey, grey, grey, SRGBColorSpace));
    });

    // The first house is drawn every way once, so the first lift doesn't wait for the graphics card.
    const isFirst = !isWarm && bounds !== null;
    if (isFirst) isWarm = true;
    if (risen === 1 || isFirst) renderScene(false);
    if (risen === 1) return;
    if (risen > 0 || isFirst) renderScene(false, layer);
    renderScene(true);
    if (risen > 0 || isFirst) {
      cover.material.opacity = risen;
      cover.render(renderer);
    }
  }

  function frame(now) {
    // `request` is still set here, so this step of the lift doesn't ask for another frame.
    if (animation) {
      animation.start ??= now;
      const { start, from, to } = animation;
      const t = Math.min(1, (now - start) / LIFT_MS);
      if (t === 1) animation = null;
      moveLift(t === 1 ? to : mix(from, to, easeLift(t)));
    }
    request = 0;
    draw();
    onDraw?.();
    if (animation) render();
  }

  // Asks for one redraw. Any number of changes before the next frame share it.
  function render() {
    if (request === 0) request = requestAnimationFrame(frame);
  }

  function setLift(t) {
    const wasMoving = animation !== null;
    animation = null;
    const to = clamp(t, 0, 1);
    if (to !== lift) moveLift(to);
    else if (wasMoving) onLift?.(lift);
  }

  // A change of size or screen keeps the scale and the point in the middle.
  function resize() {
    if (walk) return render();
    if (solidTracksFit && (gap || model?.userData.wallTops.length > 2)) solid = fitted(1);
    else if (lift === 0 && solidTracksFit) isSolidStale = true;
    limitFramings();
    render();
  }
  function watchPixelRatio() {
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      .addEventListener('change', () => { resize(); watchPixelRatio(); }, { once: true });
  }

  flat = fitted(0);
  solid = fitted(1);
  new ResizeObserver(resize).observe(canvas);
  watchPixelRatio();
  canvas.addEventListener('webglcontextlost', () => onContext?.(false));
  canvas.addEventListener('webglcontextrestored', () => {
    render();
    onContext?.(true);
  });
  render();

  return {
    canvas,
    get walk() { return walk; },
    setWalk(position) {
      if (Boolean(position) !== Boolean(walk)) {
        // Measure with the editing layout active at both ends of Walk.
        if (position) orbitSize = sizeNow();
        separateLevels(model, position ? 0 : gap);
        walkBounds = position ? boxOf(model, true).site : null;
      }
      walk = position;
      if (!walk && orbitSize) {
        const { width, height } = sizeNow();
        const changed = width !== orbitSize.width || height !== orbitSize.height;
        orbitSize = null;
        if (changed) return resize();
      }
      render();
    },
    get lift() { return lift; },
    // Whether the house is on its way down to the drawing.
    get isLowering() { return animation?.to === 0; },
    frameSwatches(el){swatchPanel=el;render()},
    get pixelsPerFoot() { return framingNow().scale; },
    setLift,

    animateLift(to) {
      if (to === lift || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setLift(to);
        return;
      }
      // Already on its way.
      if (animation?.to === to) return;
      animation = { from: lift, to, start: null };
      onLift?.(lift);
      render();
    },

    // Short houses keep one framing across floor choices. Taller houses fit the visible
    // levels, so shrinking one must also reset the camera left by its previous framing.
    setModel(group, { floor: drawnFloor = 0, show = 'both', gap: separation = 0, cutaway: cut = false, sun: light = null, hold = false } = {}) {
      sun = light;
      cutaway = cut;
      const moved = gap !== separation;
      gap = separation;
      const changed = group !== model;
      const tall = group.userData.wallTops.length > 2;
      const needsFit = gap || tall || model?.userData.wallTops.length > 2;
      const refocus = moved || (shown !== show && needsFit);
      const hasRoof = (building) => building?.children.some((part) => part.name === 'Roof');
      const followRoof = changed && solidTracksFit && (hasRoof(model) || hasRoof(group));
      floor = drawnFloor;
      shown = show;
      if (group !== model) {
        if (model) {
          stage.remove(model);
          disposeModel(model);
        }
        model = group;
      }
      if (changed || refocus) {
        // Measure in model space, before the lift scales the stage.
        stage.remove(group);
        separateLevels(group, gap);
        group.updateMatrixWorld(true);
        const { building: box, site: around, all } = boxOf(group);
        stage.add(group);
        const isSame = bounds ? bounds.equals(box) : box.isEmpty();
        // Follow a rising ridge and its undo until the user pans or zooms.
        const roofHeightChanged = followRoof && bounds && !box.isEmpty() && bounds.max.y !== box.max.y;
        if (!isSame && !hold) isSolidStale = true;
        bounds = box.isEmpty() ? null : box;
        site = around.isEmpty() ? null : around;
        reach = all.isEmpty() ? null : all;
        // While a wall is pulled, the view keeps still.
        if (!hold && (refocus || (lift > 0 && !isSame && (needsFit || roofHeightChanged)))) {
          solid = fitted(1);
          solidTracksFit = true;
          isSolidStale = false;
        }
      }
      render();
    },

    // A translucent plan footprint stays visible through slopes and when Off.
    locateRoof(section) {
      if (marker) {
        stage.remove(marker);
        marker.geometry.dispose();
        marker = null;
      }
      if (section) {
        const y = section.base + gap * section.level;
        marker = new Mesh(raise(fromRings([section.polygon]), y, y + 0.03), tint);
        stage.add(marker);
      }
      render();
    },

    // Tints the shapes in a group, which stand on a floor. Null takes them away.
    setHighlight(group, onFloor = 0) {
      clearHighlight();
      if (group) {
        for (const part of group.children) part.material = tint;
        stage.add(group);
        highlight = { group, floor: onFloor };
      }
      render();
    },

    // What of the 3D house is at a point of the screen: the floor it belongs to, the point and
    // the way the surface faces, and for a wall or something in one which wall, if that is known.
    // `openingId` is the hole in a wall that the point is in, `outside` the part outside, and
    // `isGround` says that it is the grass.
    hitModel(clientX, clientY) {
      if (lift !== 1 || walk || !model) return null;
      draw();
      const { left, top } = canvas.getBoundingClientRect();
      const { width, height } = sizeNow();
      const ray = new Raycaster();
      ray.layers.enable(HOLE_LAYER);
      camera.updateMatrixWorld();
      ray.setFromCamera(new Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2), camera);
      const meshes = [];
      model.traverseVisible((object) => { if (object.isMesh) meshes.push(object); });
      const [hit] = ray.intersectObjects(meshes, false);
      if (!hit) return null;
      let [part, wallId, outside, level] = [hit.object, null, null, null];
      for (; part.parent !== model; part = part.parent) {
        wallId ??= part.userData.wallId ?? null;
        outside ??= part.userData.outside ?? null;
        level = part.userData.level ?? level;
      }
      if (part.name.startsWith('Floor ')) level = part.userData.level;
      else if (part.name !== 'Outside') return null;
      return {
        outside, isGround: part.name === 'Outside' && !outside,
        floor: level, wallId, openingId: hit.object.userData.openingId ?? null, isWall: wallId !== null || ['Walls', 'Cutaway'].includes(hit.object.name),
        point: { x: hit.point.x, y: hit.point.y - level * gap, z: hit.point.z },
        normal: hit.face.normal.clone().transformDirection(hit.object.matrixWorld),
      };
    },

    // The point of a level plane, `y` feet up, under a point of the screen.
    pointAt(clientX, clientY, y = 0) {
      const { left, top } = canvas.getBoundingClientRect();
      const pose = poseNow();
      const { back } = axesOf(pose);
      const ground = planAt({ x: clientX - left, y: clientY - top }, framingNow(), pose, sizeNow());
      const along = (y * pose.heightScale) / back.y;
      return { x: ground.x + back.x * along, z: ground.z + back.z * along };
    },

    // Where a point of a floor in 3D shows on the canvas.
    toScreen({ x, y, z }, onFloor = 0) {
      const pose = poseNow();
      return project({ x, y: (y + onFloor * gap) * pose.heightScale, z }, framingNow(), pose, sizeNow());
    },

    // How much higher one pixel up is. Nearly from above that would be too much to steer.
    get feetPerPixelUp() {
      return 1 / (framingNow().scale * Math.max(0.3, Math.sin(poseNow().polar)));
    },

    // Marks that include walls are drawn instead of the model's.
    setMarks(group) {
      if (marks) {
        scene.remove(marks);
        disposePlanMarks(marks);
      }
      marks = group;
      scene.add(group);
      render();
    },

    // `group` shows what is being drawn. It is changed in place, so it is set only once.
    setPreview(group) {
      preview = group;
      scene.add(group);
    },

    // Shows all of a box, by default the house. In 3D this also returns to the starting angle.
    fit(box) {
      if (lift > 0) angles = START;
      flat = fitted(0, box);
      solid = fitted(1, box);
      solidTracksFit = !box || box === bounds;
      isSolidStale = false;
      limitFramings();
      render();
    },

    // Shows the whole 3D house again from the same side.
    // Makes room to put things round the house, above a panel of some pixels high. Once
    // someone chose their own view it stays.
    showGround(feet, extra) {
      if (!solidTracksFit || !site) return;
      const box = site.clone();
      for (const axis of ['x', 'z']) {
        box.min[axis] -= feet;
        box.max[axis] += feet;
      }
      box.max.y = Math.max(box.max.y, box.min.y + 0.1);
      solid = fitFraming(box, liftPose(1, angles), sizeNow(), extra);
      solidTracksFit = false;
      limitFramings();
      render();
    },
    refit() {
      solid = fitted(1);
      solidTracksFit = true;
      isSolidStale = false;
      limitFramings();
      render();
    },

    resize,
    render,

    screenToPlan(clientX, clientY) {
      const { left, top } = canvas.getBoundingClientRect();
      return planAt({ x: clientX - left, y: clientY - top }, framingNow(), poseNow(), sizeNow());
    },

    planToScreen({ x, z }) {
      const { left, top } = canvas.getBoundingClientRect();
      const point = project({ x, y: 0, z }, framingNow(), poseNow(), sizeNow());
      return { x: point.x + left, y: point.y + top };
    },

    // The drawing follows a pointer that moved this many pixels.
    panBy(dx, dy) {
      reframe((framing, pose) => shifted(framing, pose, -dx, -dy));
    },

    // Zooms around a point of the screen, by default the middle of the canvas.
    zoomAt(factor, clientX, clientY) {
      const [size, box] = [sizeNow(), site ?? EMPTY];
      const { left, top } = canvas.getBoundingClientRect();
      const dx = clientX === undefined ? 0 : clientX - left - size.width / 2;
      const dy = clientY === undefined ? 0 : clientY - top - size.height / 2;
      // Between the ends both change by the same amount, as far as both limits allow.
      const limits = [[flat, 0], [solid, 1]].filter(([, end]) => Math.abs(lift - end) < 1).map(([{ scale }, end]) =>
        scaleLimits(box, liftPose(end, angles), size).map((limit) => limit / scale));
      const lowest = Math.max(...limits.map(([low]) => Math.min(low, 1)));
      const highest = Math.min(...limits.map(([, high]) => Math.max(high, 1)));
      const by = clamp(factor, lowest, highest);
      reframe((framing, pose) => ({
        ...shifted(framing, pose, dx * (1 - 1 / by), dy * (1 - 1 / by)),
        scale: framing.scale * by,
      }), allowZoom);
    },

    // Turns the house as if the pointer were dragging its near side. Does nothing when flat.
    turnBy(dx, dy) {
      if (lift === 0) return;
      const allowed = allowances();
      angles = {
        azimuth: angles.azimuth - dx * TURN_PER_PIXEL,
        polar: clamp(angles.polar - dy * TURN_PER_PIXEL, STEEPEST, LOWEST),
      };
      if (gap && solidTracksFit) solid = fitted(1);
      limitFramings(allowed);
      render();
      onTurn?.();
    },
  };
}
