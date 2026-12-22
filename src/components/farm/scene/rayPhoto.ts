import * as THREE from 'three';
import { FloatVertexAttributeTexture, MeshBVH, MeshBVHUniformStruct, type SerializedBVH } from 'three-mesh-bvh';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { BirdType } from '@/types/farm';
import { chickenGeometry } from './birdShape';
import { liveSky } from './liveSky';
import { QUAD_VERTEX, RayKind, SHOW_FRAGMENT, SMOOTH_FRAGMENT, TRACE_FRAGMENT } from './rayShader';

/**
 * A ray-traced still of the shed. Browsers give pages no access to ray tracing hardware, so this follows light paths in
 * an ordinary shader (rayShader.ts), a sample at a time, and the picture clears over several seconds. It works on a copy:
 * the live scene's instanced birds, trees and grass become one plain list of triangles, sorted into a search tree by a
 * worker. Loaded only when a photo is asked for.
 *
 * The ready-made three-gpu-pathtracer was tried first and dropped: on Intel integrated graphics its shader had not built
 * after 80 seconds, and the page crashed.
 */

/** Birds drawn in full near the camera, and in all; beyond the first they use the light model. */
const FULL_BIRDS = 80;
const MOST_BIRDS = 1500;
/** Longest a slice of the picture may keep the graphics chip busy, in milliseconds, so the page still answers. */
const SLICE_MS = 45;
/** How often the picture on screen is refreshed, in milliseconds. */
const SHOW_MS = 500;
/** Passes that record colours and shapes for the smoothing. */
const GUIDES = 12;
const SKIP = new Set(['edit-handles', 'dimension-guides', 'sky-dome', 'selection-outline', 'weather-rain', 'birds-flock', 'sky-rig']);

interface Copier {
  positions: Float32Array;
  /** Normal, and how solid the surface is (netting lets part of the light through). */
  normals: Float32Array;
  /** Colour, and the kind of surface plus its roughness. */
  colors: Float32Array;
  at: number;
}
const vertexCount = (geometry: THREE.BufferGeometry) => geometry.index?.count ?? geometry.attributes.position.count;

const point = new THREE.Vector3();
const normal = new THREE.Vector3();
const normalMatrix = new THREE.Matrix3();

type Pose = (p: THREE.Vector3) => void;
interface Surface {
  useColors: boolean;
  kind: RayKind;
  roughness: number;
  solid: number;
}

/** Adds one copy of a geometry, placed by `matrix` and tinted, as plain triangles. */
function add(out: Copier, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, tint: THREE.Color, surface: Surface, pose?: Pose) {
  const { position, color } = geometry.attributes;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  normalMatrix.getNormalMatrix(matrix);
  const code = surface.kind + Math.min(0.98, Math.max(0.02, surface.roughness));
  const total = vertexCount(geometry);
  for (let k = 0; k < total; k += 1) {
    const i = geometry.index ? geometry.index.getX(k) : k;
    point.fromBufferAttribute(position, i);
    pose?.(point);
    point.applyMatrix4(matrix);
    normal.fromBufferAttribute(normals, i).applyMatrix3(normalMatrix).normalize();
    const p = out.at * 3;
    const q = out.at * 4;
    out.positions[p] = point.x;
    out.positions[p + 1] = point.y;
    out.positions[p + 2] = point.z;
    out.normals[q] = normal.x;
    out.normals[q + 1] = normal.y;
    out.normals[q + 2] = normal.z;
    out.normals[q + 3] = surface.solid;
    const own = surface.useColors && color;
    out.colors[q] = tint.r * (own ? color.getX(i) : 1);
    out.colors[q + 1] = tint.g * (own ? color.getY(i) : 1);
    out.colors[q + 2] = tint.b * (own ? color.getZ(i) : 1);
    out.colors[q + 3] = code;
    out.at += 1;
  }
}

/** The flock shader's main movements in plain code: folded legs when sitting, a dipped head when pecking, a stride. */
function birdPose(motion: ArrayLike<number>, pose: ArrayLike<number>, i: number): Pose {
  const gait = motion[i * 4 + 1];
  const walking = motion[i * 4 + 2];
  const peck = motion[i * 4 + 3] * (motion[i * 4] > 0.5 ? 0.95 : 0.15);
  const sit = pose[i * 3];
  return (p) => {
    const leg = 1 - THREE.MathUtils.smoothstep(p.y, 0.06, 0.09);
    const swing = Math.sin(gait + (p.x < 0 ? 0 : Math.PI)) * 0.55 * walking * leg;
    p.z += (0.1 - p.y) * Math.sin(swing) * -1;
    const head = THREE.MathUtils.smoothstep(p.z, 0.05, 0.12) * THREE.MathUtils.smoothstep(p.y, 0.19, 0.24);
    const a = peck * head;
    const y = p.y - 0.21;
    const z = p.z - 0.08;
    p.y = 0.21 + y * Math.cos(a) - z * Math.sin(a);
    p.z = 0.08 + y * Math.sin(a) + z * Math.cos(a);
    p.y = THREE.MathUtils.lerp(p.y, p.y * 0.15 + 0.005, sit * leg) - sit * (1 - leg) * 0.075;
  };
}

export interface RayPhoto {
  /** Draws one more slice; returns the finished samples per pixel. */
  step: () => number;
  /** Puts the newest state on the canvas; false when a pass is not finished yet. */
  present: () => boolean;
  dispose: () => void;
}

interface Job {
  mesh: THREE.InstancedMesh;
  count: number;
  surface: Surface;
  color: THREE.Color;
}

const kindOf = (name: string): RayKind => {
  if (name === 'environment-ground' || name === 'environment-fields') return RayKind.soil;
  if (/^environment-(broadleaf|scrub|khejri|conifer)$/.test(name)) return RayKind.leaves;
  if (name === 'roof-sheet') return RayKind.roof;
  return name === 'litter' ? RayKind.litter : RayKind.plain;
};

const averages = new WeakMap<object, { color: THREE.Color; cover: number; mask: number }>();

/** A picture's average colour, how much of it is solid, and its average as an alpha map (which reads green): the photo draws its own patterns, so that is all it needs. */
function averageOf(texture: THREE.Texture): { color: THREE.Color; cover: number; mask: number } {
  const image = texture.image as HTMLCanvasElement;
  const known = averages.get(image);
  if (known) return known;
  const result = { color: new THREE.Color(1, 1, 1), cover: 1, mask: 1 };
  const pixels = image instanceof HTMLCanvasElement ? image.getContext('2d')?.getImageData(0, 0, image.width, image.height).data : null;
  if (pixels) {
    const sum = [0, 0, 0, 0];
    for (let i = 0; i < pixels.length; i += 4) {
      const alpha = pixels[i + 3] / 255;
      for (let c = 0; c < 3; c += 1) sum[c] += pixels[i + c] * alpha;
      sum[3] += alpha;
    }
    const solid = Math.max(sum[3], 1) * 255;
    result.color.setRGB(sum[0] / solid, sum[1] / solid, sum[2] / solid, THREE.SRGBColorSpace);
    result.cover = sum[3] / (pixels.length / 4);
    result.mask = (sum[1] / 255) / (pixels.length / 4);
  }
  averages.set(image, result);
  return result;
}

/** Every solid mesh in view of the photo, with how its surface behaves. */
function collect(live: THREE.Scene): Job[] {
  const jobs: Job[] = [];
  const visit = (object: THREE.Object3D, lamp = false) => {
    if (!object.visible || SKIP.has(object.name) || object.name.startsWith('leaving:')) return;
    const mesh = object as THREE.InstancedMesh;
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (mesh.isMesh && !Array.isArray(material) && material.isMeshStandardMaterial && mesh.geometry.attributes.position) {
      const name = mesh.name || (mesh.parent?.name ?? '');
      const kind = kindOf(name);
      const picture = material.map ? averageOf(material.map) : null;
      // Netting is a see-through picture of wire on a sheet: here it stops that share of the light instead.
      const solid = (material.transparent ? material.opacity : 1) * (material.transparent || material.alphaTest > 0 ? (picture?.cover ?? 1) * (material.alphaMap ? averageOf(material.alphaMap).mask : 1) : 1);
      const color = picture ? material.color.clone().multiply(picture.color) : material.color;
      jobs.push({ mesh, count: mesh.isInstancedMesh ? mesh.count : 1, color, surface: { useColors: material.vertexColors, kind, roughness: material.roughness, solid } });
    } else if (lamp && mesh.isMesh && (mesh.material as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
      jobs.push({ mesh, count: 1, color: (mesh.material as unknown as THREE.MeshBasicMaterial).color, surface: { useColors: false, kind: RayKind.glow, roughness: 1, solid: 1 } });
    }
    object.children.forEach((child) => visit(child, lamp || object.name === 'shed-lamps'));
  };
  live.children.forEach((child) => visit(child));
  return jobs;
}

/** The scene as one list of triangles, the flock included. */
export function copyScene(live: THREE.Scene, camera: THREE.Camera, bird: BirdType): Copier {
  const jobs = collect(live);
  const bodies = live.getObjectByName('birds-bodies') as THREE.InstancedMesh | undefined;
  const eye = camera.getWorldPosition(new THREE.Vector3());
  // The nearest birds in full, the rest in the light model, each in the pose it had when the photo began.
  const birds = Array.from({ length: bodies?.count ?? 0 }, (_, i) => {
    const m = new THREE.Matrix4();
    bodies!.getMatrixAt(i, m);
    m.premultiply(bodies!.matrixWorld);
    return { i, m, far: new THREE.Vector3().setFromMatrixPosition(m).distanceTo(eye) };
  })
    .sort((a, b) => a.far - b.far)
    .slice(0, MOST_BIRDS);
  const shapes = [chickenGeometry('balanced', bird), chickenGeometry('lite', bird)];
  const shapeOf = (k: number) => shapes[k < FULL_BIRDS ? 0 : 1];

  const vertices =
    jobs.reduce((sum, job) => sum + vertexCount(job.mesh.geometry) * job.count, 0) + birds.reduce((sum, _, k) => sum + vertexCount(shapeOf(k).body) + vertexCount(shapeOf(k).details), 0);
  const out: Copier = { positions: new Float32Array(vertices * 3), normals: new Float32Array(vertices * 4), colors: new Float32Array(vertices * 4), at: 0 };

  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  for (const { mesh, count, surface, color } of jobs) {
    for (let i = 0; i < count; i += 1) {
      matrix.copy(mesh.matrixWorld);
      tint.set(1, 1, 1);
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, matrix);
        matrix.premultiply(mesh.matrixWorld);
        if (mesh.instanceColor) mesh.getColorAt(i, tint);
      }
      add(out, mesh.geometry, matrix, tint.multiply(color), surface);
    }
  }
  if (bodies) {
    const motion = bodies.geometry.attributes.aMotion.array;
    const pose = bodies.geometry.attributes.aPose.array;
    birds.forEach(({ i, m }, k) => {
      const shape = shapeOf(k);
      const stance = birdPose(motion, pose, i);
      bodies.getColorAt(i, tint);
      add(out, shape.body, m, tint, { useColors: true, kind: RayKind.plain, roughness: 0.92, solid: 1 }, stance);
      add(out, shape.details, m, tint.set(1, 1, 1), { useColors: true, kind: RayKind.plain, roughness: 0.6, solid: 1 }, stance);
    });
  }
  return out;
}

/** Builds the search tree in a worker, on its own copy of the positions. */
function buildTree(positions: Float32Array, signal: AbortSignal): Promise<Pick<SerializedBVH, 'roots' | 'index'>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./rayTree.worker.ts', import.meta.url), { type: 'module' });
    const end = () => worker.terminate();
    signal.addEventListener('abort', () => {
      end();
      reject(new Error('closed'));
    });
    worker.onmessage = ({ data }) => {
      end();
      resolve(data);
    };
    worker.onerror = (event) => {
      end();
      reject(new Error(event.message || 'worker'));
    };
    worker.postMessage(positions);
  });
}

/** Copies the live scene as the camera sees it now and prepares a ray-traced picture of it on `canvas`. */
export async function startRayPhoto(canvas: HTMLCanvasElement, live: THREE.Scene, camera: THREE.PerspectiveCamera, bird: BirdType, signal: AbortSignal): Promise<RayPhoto> {
  const { width, height } = canvas;
  live.updateMatrixWorld(true);
  const copy = copyScene(live, camera, bird);
  const tree = await buildTree(copy.positions, signal);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(copy.positions, 3));
  const bvh = MeshBVH.deserialize(tree as SerializedBVH, geometry);

  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.autoClear = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const struct = new MeshBVHUniformStruct();
  struct.updateFrom(bvh);
  const colors = new FloatVertexAttributeTexture();
  colors.updateFrom(new THREE.BufferAttribute(copy.colors, 4));
  const normals = new FloatVertexAttributeTexture();
  normals.updateFrom(new THREE.BufferAttribute(copy.normals, 4));

  // The live sky, photographed all round, lights the copy: that is where the soft shade under the roof comes from.
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const dome = live.getObjectByName('sky-dome') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
  if (dome) {
    const skyMaterial = dome.material.clone();
    // The sun is drawn as a light: left in the sky as well, its tiny bright disc would speckle the picture.
    skyMaterial.uniforms.uSunColor.value = new THREE.Color(0, 0, 0);
    skyMaterial.uniforms.uFlash.value = 0;
    const ball = new THREE.Mesh(dome.geometry, skyMaterial);
    ball.frustumCulled = false;
    const sky = new THREE.Scene();
    sky.add(ball);
    renderer.autoClear = true;
    new THREE.CubeCamera(0.1, 10, cube).update(renderer, sky);
    renderer.autoClear = false;
    skyMaterial.dispose();
  }

  const key = live.getObjectByName('sky-key') as THREE.DirectionalLight | undefined;
  const lamps: THREE.Vector4[] = [];
  const lampLight = new THREE.Color(0, 0, 0);
  live.getObjectByName('shed-lamps')?.traverse((object) => {
    const lamp = object as THREE.PointLight;
    if (!lamp.isPointLight) return;
    const at = lamp.getWorldPosition(new THREE.Vector3());
    lamps.push(new THREE.Vector4(at.x, at.y, at.z, 1));
    lampLight.copy(lamp.color).multiplyScalar(lamp.intensity * 0.32);
  });
  const lampCount = Math.max(1, lamps.length);
  while (lamps.length < 3) lamps.push(new THREE.Vector4(0, 0, 0, 0));
  lamps.forEach((lamp) => (lamp.w *= lampCount / 3));

  const view = camera.clone();
  view.aspect = width / height;
  view.updateProjectionMatrix();
  const fog = live.fog as THREE.Fog | null;
  const trace = new THREE.ShaderMaterial({
    uniforms: {
      bvh: { value: struct },
      uColors: { value: colors },
      uNormals: { value: normals },
      uSky: { value: cube.texture },
      uCameraWorld: { value: camera.matrixWorld.clone() },
      uInverseProjection: { value: view.projectionMatrixInverse.clone() },
      uSize: { value: new THREE.Vector2(width, height) },
      uSeed: { value: 0 },
      uSunDirection: { value: key ? key.position.clone().normalize() : new THREE.Vector3(0, 1, 0) },
      uSunLight: { value: key ? key.color.clone().multiplyScalar(key.intensity * 1.5) : new THREE.Color(0, 0, 0) },
      uLamps: { value: lamps },
      uLampLight: { value: lampLight },
      uHaze: { value: liveSky.uSkyLow.value.clone() },
      uHazeRange: { value: new THREE.Vector2(fog?.near ?? 1e5, fog?.far ?? 2e5) },
      uWetness: { value: liveSky.uWet.value },
      uGuide: { value: 0 },
    },
    vertexShader: QUAD_VERTEX,
    fragmentShader: TRACE_FRAGMENT,
    // Each sample is added onto the sum.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
  });
  const exact = renderer.extensions.has('EXT_float_blend');
  const sum = new THREE.WebGLRenderTarget(width, height, { type: exact ? THREE.FloatType : THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const paint = sum.clone();
  const shape = sum.clone();
  const smoothed = [0, 1].map(() => new THREE.WebGLRenderTarget(width, height, { type: exact ? THREE.FloatType : THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }));
  const quad = { vertexShader: QUAD_VERTEX, depthTest: false, depthWrite: false };
  const smooth = new THREE.ShaderMaterial({
    ...quad,
    fragmentShader: SMOOTH_FRAGMENT,
    uniforms: { uLight: { value: null }, uPaint: { value: paint.texture }, uShape: { value: shape.texture }, uStep: { value: 1 }, uSamples: { value: 1 }, uFirst: { value: true } },
  });
  const smoothQuad = new FullScreenQuad(smooth);
  const show = new THREE.ShaderMaterial({ ...quad, fragmentShader: SHOW_FRAGMENT, uniforms: { uLight: { value: null }, uPaint: { value: paint.texture } } });
  const traceQuad = new FullScreenQuad(trace);
  const showQuad = new FullScreenQuad(show);
  renderer.setClearColor(0x000000, 0);
  for (const target of [sum, paint, shape]) {
    renderer.setRenderTarget(target);
    renderer.clear();
    target.scissorTest = true;
  }

  const dispose = () => {
    struct.dispose();
    colors.dispose();
    normals.dispose();
    [geometry, cube, sum, paint, shape, ...smoothed, trace, smooth, show, traceQuad, smoothQuad, showQuad, renderer].forEach((item) => item.dispose());
    renderer.forceContextLoss();
  };
  try {
    const stage = new THREE.Scene();
    stage.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), trace));
    await renderer.compileAsync(stage, view);
    if (signal.aborted) throw new Error('closed');
  } catch (error) {
    dispose();
    throw error;
  }

  let samples = 0;
  let row = 0;
  let rows = 12;
  let guides = 0;
  let shown = 0;
  const pixelType = exact ? Float32Array : Uint16Array;
  const probe = new pixelType(4);

  /** Draws one band of a pass onto `target`, as tall as the chip can finish without holding up the page. True at the end. */
  const band = (target: THREE.WebGLRenderTarget, guide: number, seed: number): boolean => {
    const tall = Math.min(Math.max(2, Math.round(rows)), height - row);
    target.scissor.set(0, row, width, tall);
    trace.uniforms.uSeed.value = seed;
    trace.uniforms.uGuide.value = guide;
    renderer.setRenderTarget(target);
    const before = performance.now();
    traceQuad.render(renderer);
    // Reading one pixel back waits for the band, so its real cost is known.
    renderer.readRenderTargetPixels(target, 0, row, 1, 1, probe);
    const spent = performance.now() - before;
    rows = Math.min(height, Math.max(2, rows * Math.min(1.5, Math.max(0.4, (SLICE_MS * 0.6) / Math.max(spent, 0.5)))));
    row += tall;
    if (row < height) return false;
    row = 0;
    return true;
  };

  /** Opens the exposure in the shade by day, as a camera would; night keeps its dark. */
  const meter = () => {
    const line = new pixelType(width * 4);
    let total = 0;
    let count = 0;
    for (let y = Math.floor(height / 24); y < height; y += Math.floor(height / 12)) {
      renderer.readRenderTargetPixels(sum, 0, y, width, 1, line);
      for (let x = 0; x < line.length; x += 16) {
        const [r, g, b] = [0, 1, 2].map((c) => (exact ? line[x + c] : THREE.DataUtils.fromHalfFloat(line[x + c])) / samples);
        total += Math.log(0.01 + 0.3 * r + 0.6 * g + 0.1 * b);
        count += 1;
      }
    }
    const most = THREE.MathUtils.lerp(1.15, 2.4, Math.min(1, liveSky.daylight));
    renderer.toneMappingExposure = THREE.MathUtils.clamp(1.05 * (0.28 / Math.exp(total / count)) ** 0.7, 1.05, most);
  };

  const present = () => {
    // Half-way down a pass some pixels have one sample more than others.
    if (row !== 0 || samples === 0) return false;
    let light = sum.texture;
    smooth.uniforms.uSamples.value = samples;
    [1, 2, 4].forEach((step, pass) => {
      smooth.uniforms.uLight.value = light;
      smooth.uniforms.uStep.value = step;
      smooth.uniforms.uFirst.value = pass === 0;
      renderer.setRenderTarget(smoothed[pass % 2]);
      smoothQuad.render(renderer);
      light = smoothed[pass % 2].texture;
    });
    show.uniforms.uLight.value = light;
    renderer.setRenderTarget(null);
    showQuad.render(renderer);
    shown = performance.now();
    return true;
  };

  return {
    step: () => {
      const started = performance.now();
      while (performance.now() - started < SLICE_MS) {
        if (guides < GUIDES) {
          // The colours in one round, the shapes in the next.
          if (band(guides % 2 ? shape : paint, 1 + (guides % 2), 1000 + (guides >> 1))) guides += 1;
        } else if (band(sum, 0, samples + 1)) {
          samples += 1;
          if (samples === 1 || samples === 6) meter();
          break;
        }
      }
      if (performance.now() - shown > SHOW_MS) present();
      return samples;
    },
    present,
    dispose,
  };
}
