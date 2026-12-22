import * as THREE from 'three';

/**
 * Shared by every part of the home page's dawn scene: the light, the clock and uniforms the materials read, seeded
 * noise, and the haze. Everything is generated here; the scene downloads no models or textures.
 */

/** Where the sun stands: low, behind the shed as the opening camera sees it. */
export const SUN = new THREE.Vector3(-0.52, 0.17, -0.84).normalize();

/** One set of uniforms for the whole scene, written once per frame by DawnRig. */
export const dawn = {
  uTime: { value: 0 },
  uSun: { value: SUN },
  /** 0 roof shut, 1 roof open. */
  uOpen: { value: 0 },
  /** 1 once the camera is in the shed. */
  uInside: { value: 0 },
  uHazeFar: { value: new THREE.Color('#4f6259') },
  uHazeSun: { value: new THREE.Color('#d8954a') },
};

/** The shed, in metres. */
export const SHED = { halfWidth: 3.8, halfLength: 6.6, eaves: 2.7, ridge: 4.35, plinth: 0.12, wall: 0.84 } as const;

export function seeded(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERM = (() => {
  const random = seeded(77);
  return Float32Array.from({ length: 65536 }, () => random());
})();
const lattice = (x: number, y: number, period: number) => {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  return PERM[(px * 197 + py * 5779) & 65535];
};

/** Smooth value noise in 0..1, repeating every `period` cells. */
export function noise2(x: number, y: number, period = 4096): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = lattice(ix, iy, period);
  const b = lattice(ix + 1, iy, period);
  const c = lattice(ix, iy + 1, period);
  const d = lattice(ix + 1, iy + 1, period);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, octaves: number, period = 4096): number {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += noise2(x, y, period) * amp;
    total += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
    period *= 2;
  }
  return sum / total;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ground height: a level pad for the shed on a low mound, rolling fields, then ridged hills in the haze. */
export function groundAt(x: number, z: number): number {
  const d = Math.hypot(Math.max(0, Math.abs(x) - SHED.halfWidth - 0.8), Math.max(0, Math.abs(z) - SHED.halfLength - 0.8));
  const off = smooth(0.4, 7, d);
  const far = Math.hypot(x, z);
  const rolling = (fbm(x * 0.06 + 9, z * 0.06 + 4, 4) - 0.5) * 4.2 + (fbm(x * 0.5, z * 0.5, 3) - 0.5) * 0.5;
  const ridge = 1 - Math.abs(fbm(x * 0.0125 + 31, z * 0.0125 + 17, 4) * 2 - 1);
  const hills = Math.pow(ridge, 1.7) * 38 * smooth(48, 150, far) + smooth(90, 210, far) * 7;
  return off * (rolling - 1.5 * smooth(0, 16, d)) + hills;
}

/** A tiling texture: R and G hold the slope of a rough surface, B its height, A a broad stain mask. */
export function surfaceTexture(size = 512): THREE.DataTexture {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * 8;
      const v = (y / size) * 8;
      const pits = fbm(u * 6, v * 6, 2, 48);
      height[y * size + x] = fbm(u, v, 6, 8) * 0.8 + (pits > 0.62 ? -(pits - 0.62) * 0.9 : 0) + 0.1;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, 128 + (at(x + 1, y) - at(x - 1, y)) * 1500));
      data[i + 1] = Math.max(0, Math.min(255, 128 + (at(x, y + 1) - at(x, y - 1)) * 1500));
      data[i + 2] = Math.max(0, Math.min(255, at(x, y) * 255));
      data[i + 3] = fbm((x / size) * 4 + 3, (y / size) * 4 + 7, 4, 4) * 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

const HAZE = /* glsl */ `
#ifdef USE_FOG
  vec3 hazeDir = normalize( vDawnWorld - cameraPosition );
  float hazeDist = length( vDawnWorld - cameraPosition );
  float hazeSun = pow( max( dot( hazeDir, uSun ), 0.0 ), 5.0 );
  // Thicker in the hollows, thinner up the hills.
  float hazeLow = exp( -max( vDawnWorld.y + 1.5, 0.0 ) * 0.075 );
  float haze = 1.0 - exp( -pow( hazeDist * fogDensity, 1.35 ) * ( 0.35 + 0.95 * hazeLow ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( uHazeFar, uHazeSun, hazeSun ), clamp( haze, 0.0, 1.0 ) );
#endif
`;

interface Patch {
  uniforms?: Record<string, THREE.IUniform>;
  vertexHead?: string;
  /** Runs after the vertex is in `transformed`, before it is projected. */
  vertex?: string;
  fragmentHead?: string;
  /** Edits `diffuseColor`. */
  color?: string;
  /** Edits `roughnessFactor`. */
  roughness?: string;
  /** Edits `normal` (view space). */
  normal?: string;
  /** Adds to `totalEmissiveRadiance`. */
  glow?: string;
}

/** A physically lit material with the dawn haze, a world position (`vDawnWorld`) and a surface position (`vDawnLocal`). */
export function dawnMaterial(key: string, parameters: THREE.MeshStandardMaterialParameters, patch: Patch = {}): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, dawn, patch.uniforms);
    const shared = 'uniform float uTime; uniform float uOpen; uniform vec3 uSun;\nvarying vec3 vDawnWorld; varying vec3 vDawnLocal; varying float vDawnSeed;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${shared}\n${patch.vertexHead ?? ''}`)
      .replace(
        '#include <project_vertex>',
        `vDawnLocal = position;
         vDawnSeed = 0.0;
         vec4 dawnAt = vec4( transformed, 1.0 );
         #ifdef USE_INSTANCING
           vDawnSeed = fract( sin( dot( instanceMatrix[3].xyz, vec3( 12.99, 78.23, 37.72 ) ) ) * 43758.55 );
           dawnAt = instanceMatrix * dawnAt;
         #endif
         dawnAt = modelMatrix * dawnAt;
         ${patch.vertex ?? ''}
         vDawnWorld = dawnAt.xyz;
         vec4 mvPosition = viewMatrix * dawnAt;
         gl_Position = projectionMatrix * mvPosition;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${shared}\nuniform vec3 uHazeFar; uniform vec3 uHazeSun;\n${patch.fragmentHead ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${patch.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${patch.roughness ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${patch.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${patch.glow ?? ''}`)
      .replace('#include <fog_fragment>', HAZE);
  };
  material.customProgramCacheKey = () => `dawn-${key}`;
  return material;
}

/** Tilts the normal by the surface texture, sampled in world space on the axis the face looks along. */
export const TRIPLANAR = /* glsl */ `
uniform sampler2D uSurface;
vec4 surfaceAt( vec3 p, vec3 n, float scale ) {
  vec3 a = abs( n );
  vec2 uv = a.y > a.x && a.y > a.z ? p.xz : ( a.x > a.z ? p.zy : p.xy );
  return texture2D( uSurface, uv * scale );
}
vec3 roughen( vec3 normalV, vec3 p, vec3 worldN, float scale, float amount ) {
  vec4 s = surfaceAt( p, worldN, scale );
  vec2 g = ( s.rg - 0.5 ) * amount;
  vec3 a = abs( worldN );
  vec3 bent = a.y > a.x && a.y > a.z ? vec3( g.x, 0.0, g.y ) : ( a.x > a.z ? vec3( 0.0, g.y, g.x ) : vec3( g.x, g.y, 0.0 ) );
  return normalize( normalV - ( viewMatrix * vec4( bent, 0.0 ) ).xyz );
}
`;
