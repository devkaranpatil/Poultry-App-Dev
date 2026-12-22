import { useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import type { SceneReach, WeatherId } from '@/lib/sceneEnvironment';
import { liveSky } from './liveSky';
import { sceneTime, useSceneClock } from './sceneMaterials';
import type { RenderQuality } from './shedLayout';
import { useDisposal } from './structureHelpers';

/**
 * Rain and snow falling round the shed, and snow lying on the ground. Every drop or flake is placed once and moved by
 * its shader (falling, wrapping back to the top), so thousands cost the CPU nothing per frame. None start over the
 * shed and its roof overhang, so nothing falls through the roof onto the birds.
 */

/** How many drops or flakes at each quality. */
const RAIN_COUNT: Record<RenderQuality, number> = { high: 9000, balanced: 5000, lite: 1800 };
const SNOW_COUNT: Record<RenderQuality, number> = { high: 6000, balanced: 3500, lite: 1400 };
/** The column the weather falls through, metres up. */
const HEIGHT = 28;
/** Rain slants with the wind: metres sideways per metre fallen, for each unit of wind. */
const SLANT = 0.085;

interface WeatherEffectsProps {
  weather: WeatherId;
  quality: RenderQuality;
  reach: SceneReach;
  /** The shed and its overhang, kept clear of falling weather. */
  halfWidth: number;
  halfLength: number;
}

/** Random points round the shed, skipping its roof. A fixed seed keeps the pattern the same between renders. */
function scatter(count: number, half: number, hw: number, hl: number): Float32Array {
  const points = new Float32Array(count * 2);
  let seed = 1234567;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < count; i += 1) {
    let x = 0;
    let z = 0;
    for (let tries = 0; tries < 20; tries += 1) {
      x = (random() * 2 - 1) * half;
      z = (random() * 2 - 1) * half;
      if (Math.abs(x) > hw || Math.abs(z) > hl) break;
    }
    points[i * 2] = x;
    points[i * 2 + 1] = z;
  }
  return points;
}

let fade: THREE.DataTexture | null = null;
/** A round alpha map: solid to 55 % of the radius, fading to nothing at the rim (shared, never disposed). */
function radialFade(): THREE.DataTexture {
  if (fade) return fade;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const t = Math.min(1, Math.max(0, (r - 0.55) / 0.45));
      const v = Math.round(255 * (1 - t * t * (3 - 2 * t)));
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  fade = new THREE.DataTexture(data, size, size);
  fade.needsUpdate = true;
  return fade;
}

const RAIN_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uHeight;
uniform float uLength;
uniform float uWind;
uniform float uNear;
uniform float uFar;
attribute float aSeed;
attribute float aEnd;
varying float vAlpha;
void main() {
  float speed = 9.0 + fract( aSeed * 7.13 ) * 3.0;
  float fall = mod( aSeed * uHeight - uTime * speed, uHeight );
  float y = fall + aEnd * uLength;
  vec3 p = vec3( position.x - uWind * SLANT_PER_WIND * y, y, position.z );
  vec4 mv = modelViewMatrix * vec4( p, 1.0 );
  // The streak fades to its top, and with distance into the haze.
  vAlpha = ( 1.0 - aEnd * 0.85 ) * ( 1.0 - smoothstep( uNear, uFar, -mv.z ) );
  gl_Position = projectionMatrix * mv;
}
`;

const RAIN_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
void main() {
  gl_FragColor = vec4( uColor, uOpacity * vAlpha );
}
`;

const SNOW_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uHeight;
uniform float uScale;
uniform float uNear;
uniform float uFar;
attribute float aSeed;
varying float vAlpha;
void main() {
  float speed = 0.7 + fract( aSeed * 3.7 ) * 0.6;
  float fall = mod( aSeed * uHeight - uTime * speed, uHeight );
  // Flakes drift and turn as they come down.
  float drift = uTime * 0.6 + aSeed * 40.0;
  vec3 p = vec3( position.x + sin( drift ) * 0.5, fall, position.z + cos( drift * 0.8 ) * 0.5 );
  vec4 mv = modelViewMatrix * vec4( p, 1.0 );
  vAlpha = 1.0 - smoothstep( uNear, uFar, -mv.z );
  // Flakes 12 to 22 cm across as the eye sees them (a clump of crystals blurred by its fall), never under 1.5 px.
  gl_PointSize = max( 1.5, ( 0.12 + fract( aSeed * 11.0 ) * 0.1 ) * uScale / max( -mv.z, 0.1 ) );
  gl_Position = projectionMatrix * mv;
}
`;

const SNOW_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  // A soft round flake.
  float d = length( gl_PointCoord - 0.5 );
  if ( d > 0.5 ) discard;
  gl_FragColor = vec4( uColor, vAlpha * smoothstep( 0.5, 0.1, d ) * 0.95 );
}
`;

export function WeatherEffects({ weather, quality, reach, halfWidth, halfLength }: WeatherEffectsProps) {
  const still = usePrefersReducedMotion();
  useSceneClock(!still && (weather === 'rain' || weather === 'snow'));
  const viewHeight = useThree((state) => state.size.height);
  const half = Math.min(reach.extent * 0.9 + 10, 90);
  // Clear of the roof: the overhang is about a metre, with a margin for the wind's slant.
  const hw = halfWidth + 1.6;
  const hl = halfLength + 1.6;

  const built = useMemo(() => {
    if (weather === 'rain') {
      const count = RAIN_COUNT[quality];
      const points = scatter(count, half, hw, hl);
      const positions = new Float32Array(count * 2 * 3);
      const seeds = new Float32Array(count * 2);
      const ends = new Float32Array(count * 2);
      for (let i = 0; i < count; i += 1) {
        const seed = (i * 0.618034) % 1;
        for (let e = 0; e < 2; e += 1) {
          const k = i * 2 + e;
          positions[k * 3] = points[i * 2];
          positions[k * 3 + 2] = points[i * 2 + 1];
          seeds[k] = seed;
          ends[k] = e;
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      geometry.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
      const material = new THREE.ShaderMaterial({
        uniforms: {
          uTime: sceneTime,
          uHeight: { value: HEIGHT },
          uLength: { value: 0.55 },
          uWind: liveSky.uWind,
          uNear: { value: half * 0.5 },
          uFar: { value: half * 1.4 },
          uColor: { value: new THREE.Color('#c9d4de') },
          uOpacity: { value: 0.55 },
        },
        defines: { SLANT_PER_WIND: SLANT.toFixed(3) },
        vertexShader: RAIN_VERTEX,
        fragmentShader: RAIN_FRAGMENT,
        transparent: true,
        depthWrite: false,
      });
      const object = new THREE.LineSegments(geometry, material);
      object.name = 'weather-rain-drops';
      object.frustumCulled = false;
      return { object, items: [geometry, material] };
    }
    if (weather === 'snow') {
      const count = SNOW_COUNT[quality];
      const points = scatter(count, half, hw, hl);
      const positions = new Float32Array(count * 3);
      const seeds = new Float32Array(count);
      for (let i = 0; i < count; i += 1) {
        positions[i * 3] = points[i * 2];
        positions[i * 3 + 2] = points[i * 2 + 1];
        seeds[i] = (i * 0.618034) % 1;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      const material = new THREE.ShaderMaterial({
        uniforms: {
          uTime: sceneTime,
          uHeight: { value: HEIGHT * 0.7 },
          uScale: { value: viewHeight * 0.9 },
          uNear: { value: half * 0.5 },
          uFar: { value: half * 1.4 },
          uColor: { value: new THREE.Color('#ffffff') },
        },
        vertexShader: SNOW_VERTEX,
        fragmentShader: SNOW_FRAGMENT,
        transparent: true,
        depthWrite: false,
      });
      const flakes = new THREE.Points(geometry, material);
      flakes.name = 'weather-snow-flakes';
      flakes.frustumCulled = false;
      // Snow lying round the shed, fading out at its edge into the haze; the shed's plinth stands above it, so the
      // litter inside stays dry.
      const coverGeometry = new THREE.CircleGeometry(half * 2.4, 64);
      const coverMaterial = new THREE.MeshStandardMaterial({ color: '#f3f6f9', roughness: 0.95, transparent: true, opacity: 0.9, alphaMap: radialFade(), depthWrite: false });
      const cover = new THREE.Mesh(coverGeometry, coverMaterial);
      cover.name = 'weather-snow-cover';
      cover.rotation.x = -Math.PI / 2;
      cover.position.y = 0.012;
      cover.receiveShadow = true;
      const group = new THREE.Group();
      group.add(flakes, cover);
      return { object: group, items: [geometry, material, coverGeometry, coverMaterial] };
    }
    return null;
  }, [weather, quality, half, hw, hl, viewHeight]);
  // Drizzle is fewer, fainter drops of the same rain; the colour follows the sky so it does not glow at night.
  useFrame(() => {
    if (weather !== 'rain' || !(built?.object instanceof THREE.LineSegments)) return;
    const heavy = liveSky.uRain.value;
    built.object.geometry.setDrawRange(0, 2 * Math.round(RAIN_COUNT[quality] * (0.15 + 0.85 * heavy)));
    const uniforms = (built.object.material as THREE.ShaderMaterial).uniforms;
    uniforms.uOpacity.value = 0.25 + 0.35 * heavy;
    uniforms.uColor.value.copy(liveSky.uSkyLow.value).multiplyScalar(1.25).addScalar(0.06 + liveSky.uFlash.value * 0.5);
  });
  const items = useMemo(() => built?.items ?? [], [built]);
  useDisposal(items);

  if (!built) return null;
  return (
    <group name={`weather-${weather}`}>
      <primitive object={built.object} />
    </group>
  );
}
