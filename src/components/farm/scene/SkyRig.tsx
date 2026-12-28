import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { DayClock } from '@/lib/dayClock';
import type { EnvironmentId, SceneReach } from '@/lib/sceneEnvironment';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { LANDSCAPE_LOOKS } from './environmentLooks';
import { liveSky } from './liveSky';
import { sceneTime } from './sceneMaterials';
import type { RenderQuality } from './shedLayout';
import { skyAt } from './skyState';

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 );
  gl_Position = p.xyww;
}`;

/** The whole sky in one pass: haze to zenith, sun, moon and stars, moving cloud lit from the sun's side, and lightning. */
const SKY_FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform float uTime; uniform float uCover; uniform float uGlow; uniform float uStars; uniform float uFlash; uniform float uDay; uniform float uVeil;
uniform vec3 uSun; uniform vec3 uMoon; uniform vec3 uLow; uniform vec3 uHigh; uniform vec3 uCloud; uniform vec3 uSunColor; uniform vec2 uBolt;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float noise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
float fbm( vec2 p ) {
  float v = 0.0; float a = 0.5;
  for ( int i = 0; i < OCTAVES; i ++ ) { v += a * noise( p ); p = p * 2.03 + 17.1; a *= 0.5; }
  return v / ( 1.0 - a * 2.0 );
}
void main() {
  vec3 d = normalize( vDir );
  float up = max( d.y, 0.0 );
  float toSun = max( dot( d, uSun ), 0.0 );
  float toMoon = max( dot( d, uMoon ), 0.0 );
  vec3 c = mix( uLow, uHigh, pow( smoothstep( 0.0, 0.5, up ), 0.6 ) );
  c = mix( c, vec3( 1.0, 0.50, 0.20 ), uGlow * pow( toSun, 4.0 ) * ( 1.0 - smoothstep( 0.0, 0.6, up ) ) * 0.75 );
  if ( uStars > 0.01 ) {
    // Round points on an even grid of the sky, a few of them brighter.
    vec2 sky = vec2( atan( d.x, d.z ) * 60.0 * sqrt( max( 1.0 - d.y * d.y, 0.02 ) ), asin( clamp( d.y, -1.0, 1.0 ) ) * 60.0 );
    vec2 cell = floor( sky );
    vec2 spot = vec2( hash( cell ), hash( cell + 41.3 ) ) * 0.7 + 0.15;
    float size = pow( hash( cell + 7.7 ), 9.0 );
    float star = smoothstep( 0.05 + size * 0.07, 0.0, length( fract( sky ) - spot ) ) * ( 0.35 + 1.4 * size ) * step( 0.35, hash( cell + 19.1 ) );
    c += star * uStars * smoothstep( 0.0, 0.2, up ) * ( 0.8 + 0.2 * sin( uTime * 2.0 + cell.x * 3.1 ) ) * vec3( 0.85, 0.9, 1.0 );
  }
  float sunUp = smoothstep( -0.08, 0.02, uSun.y );
  c += uSunColor * ( smoothstep( 0.99955, 0.9998, toSun ) * 3.0 + pow( toSun, 220.0 ) * 0.35 ) * sunUp * uDay * ( 1.0 - uVeil );
  float moonDisc = smoothstep( 0.99925, 0.9994, toMoon );
  c = mix( c, vec3( 0.92, 0.94, 1.0 ) * ( 0.75 + 0.25 * noise( d.xy * 90.0 ) ), moonDisc * ( 1.0 - uDay ) * ( 1.0 - uVeil ) );
  c += vec3( 0.35, 0.42, 0.62 ) * pow( toMoon, 60.0 ) * 0.22 * ( 1.0 - uDay ) * ( 1.0 - uVeil );
  #if OCTAVES > 0
    vec2 uv = d.xz / ( up + 0.16 );
    vec2 drift = vec2( uTime * 0.006, uTime * 0.0025 );
    float body = fbm( uv * 0.9 + drift );
    float lit = fbm( uv * 0.9 + drift + uSun.xz * 0.12 );
    float cloud = smoothstep( 1.0 - uCover * 0.95, 1.18 - uCover * 0.75, body + 0.12 ) * smoothstep( 0.0, 0.16, up );
    vec3 shadeSide = uCloud * mix( 0.72, 0.55, uCover );
    vec3 tint = mix( shadeSide, uCloud, clamp( 0.65 + ( body - lit ) * 4.0, 0.0, 1.0 ) );
    tint += uSunColor * pow( toSun, 6.0 ) * 0.25 * uDay * ( 1.0 - uCover );
    c = mix( c, tint, cloud * 0.9 );
  #endif
  // Lightning: the cloud lights up round the strike, and a branching bolt drops to the horizon.
  if ( uFlash > 0.005 ) {
    float az = atan( d.x, d.z ) - uBolt.x;
    az = atan( sin( az ), cos( az ) );
    c += vec3( 0.62, 0.70, 0.95 ) * uFlash * ( 0.18 + 0.7 * exp( -az * az * 5.0 ) * smoothstep( 0.7, 0.05, up ) );
    float path = ( fbm1( up * 9.0 + uBolt.y ) - 0.5 ) * 0.34 + ( fbm1( up * 40.0 + uBolt.y * 3.0 ) - 0.5 ) * 0.05;
    float bolt = smoothstep( 0.006, 0.0, abs( az - path ) ) * smoothstep( 0.48, 0.36, up );
    float fork = smoothstep( 0.004, 0.0, abs( az - path - ( 0.24 - up ) * 0.7 ) ) * step( up, 0.24 );
    c += vec3( 0.9, 0.94, 1.0 ) * ( bolt + fork * 0.5 ) * uFlash * 2.2 * step( 0.0, d.y );
  }
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace('void main() {', 'float fbm1( float x ) { float i = floor( x ); float f = fract( x ); return mix( hash( vec2( i, 3.7 ) ), hash( vec2( i + 1.0, 3.7 ) ), f ); }\nvoid main() {');

const OCTAVES: Record<RenderQuality, number> = { high: 5, balanced: 3, lite: 0 };
/** Seconds between strikes: far apart, so the flashes never flicker. */
const STRIKE_GAP: [number, number] = [6, 15];

interface SkyRigProps {
  clock: DayClock;
  environment: EnvironmentId;
  quality: RenderQuality;
  reach: SceneReach;
  /** Looking at all the land: the haze stands back behind it. */
  clear?: boolean;
}

/** The sky and every light, moved each frame by the day clock without re-rendering React. */
export function SkyRig({ clock, environment, quality, reach, clear = false }: SkyRigProps) {
  const land = LANDSCAPE_LOOKS[environment];
  const still = usePrefersReducedMotion();
  const scene = useThree((state) => state.scene);
  const key = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const last = useRef('');
  const haze = useRef({ near: 50, far: 300 });
  const strike = useRef({ wait: 3, age: 9 });

  const dome = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      defines: { OCTAVES: OCTAVES[quality] },
      uniforms: {
        uTime: sceneTime,
        uFlash: liveSky.uFlash,
        uLow: liveSky.uSkyLow,
        uHigh: liveSky.uSkyHigh,
        uCover: { value: 0.3 },
        uGlow: { value: 0 },
        uStars: { value: 0 },
        uDay: { value: 1 },
        uVeil: { value: 0 },
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uMoon: { value: new THREE.Vector3(0, -1, 0) },
        uCloud: { value: new THREE.Color('#ffffff') },
        uSunColor: { value: new THREE.Color('#fff6e6') },
        uBolt: { value: new THREE.Vector2(0, 0) },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), material);
    mesh.name = 'sky-dome';
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    // The sky is never what a click is aimed at.
    mesh.raycast = () => undefined;
    return { mesh, material };
  }, [quality]);
  useEffect(
    () => () => {
      dome.mesh.geometry.dispose();
      dome.material.dispose();
    },
    [dome]
  );

  // The fog object is made once and only its numbers change, so no material has to recompile.
  useEffect(() => {
    const before = scene.fog;
    scene.fog = new THREE.Fog('#dfe7ea', 50, 300);
    last.current = '';
    return () => {
      scene.fog = before;
    };
  }, [scene]);
  useEffect(() => {
    last.current = '';
  }, [environment, quality, reach, dome]);

  const sunDistance = reach.shadowHalf + 60;
  useFrame(({ camera }, delta) => {
    clock.tick(delta);
    const now = clock.get();
    const signature = `${now.hour.toFixed(3)}|${now.storm.toFixed(3)}|${now.veil}`;
    const lite = quality === 'lite';
    const uniforms = dome.material.uniforms;
    if (signature !== last.current && key.current && fill.current && rim.current && hemi.current && ambient.current) {
      last.current = signature;
      const sky = skyAt(now, land);
      const boost = quality === 'high' ? 1 : 0.95;
      key.current.position.copy(sky.key.direction).multiplyScalar(sunDistance);
      key.current.color.copy(sky.key.color);
      key.current.intensity = sky.key.intensity * boost;
      fill.current.position.set(-key.current.position.x, key.current.position.y * 0.6 + 10, -key.current.position.z);
      fill.current.color.copy(sky.fill.color);
      fill.current.intensity = sky.fill.intensity * boost;
      rim.current.color.copy(sky.rim.color);
      rim.current.intensity = sky.rim.intensity * boost;
      hemi.current.color.copy(sky.hemisphere.sky);
      hemi.current.groundColor.copy(sky.hemisphere.ground);
      hemi.current.intensity = sky.hemisphere.intensity * (quality === 'high' ? 1 : 1.1);
      ambient.current.userData.base = sky.ambient * (quality === 'high' ? 1 : 1.2);

      const fog = scene.fog as THREE.Fog | null;
      if (fog) {
        fog.color.copy(sky.fog);
        haze.current = { near: reach.fogNear * land.fogScale * sky.fogNear * (lite ? 0.77 : 1), far: reach.fogFar * land.fogScale * sky.fogFar * (lite ? 0.72 : 1) };
      }
      liveSky.uSkyLow.value.copy(sky.fog);
      liveSky.uSkyHigh.value.copy(sky.zenith);
      liveSky.uWet.value = sky.wet;
      liveSky.uRain.value = sky.rain;
      liveSky.uWind.value = sky.wind;
      liveSky.shade = sky.shade;
      liveSky.daylight = sky.daylight;
      liveSky.lamps = sky.lamps;
      uniforms.uCover.value = sky.cover;
      uniforms.uGlow.value = sky.glow;
      uniforms.uStars.value = sky.stars;
      uniforms.uDay.value = sky.daylight;
      uniforms.uVeil.value = Math.min(1, now.veil === 'none' ? sky.cover * 1.6 - 0.6 : 1);
      uniforms.uSun.value.copy(sky.sun);
      uniforms.uMoon.value.copy(sky.moon);
      uniforms.uCloud.value.copy(sky.cloud);
      uniforms.uSunColor.value.copy(sky.key.color);
      strike.current.wait = Math.min(strike.current.wait, 3);
      strike.current.age = sky.thunder > 0 ? strike.current.age : 9;
      key.current.userData.thunder = sky.thunder;
    }

    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      const behind = clear ? camera.position.length() + reach.extent : 0;
      fog.near = Math.max(haze.current.near, behind);
      fog.far = Math.max(haze.current.far, behind * 2);
    }

    // Lightning: one soft pulse with a weaker second beat, never under reduced motion.
    const s = strike.current;
    const thunder = (key.current?.userData.thunder as number | undefined) ?? 0;
    if (thunder > 0.02 && !still) {
      s.age += delta;
      s.wait -= delta * (0.4 + thunder * 0.6);
      if (s.wait <= 0) {
        s.wait = STRIKE_GAP[0] + Math.random() * (STRIKE_GAP[1] - STRIKE_GAP[0]);
        s.age = 0;
        uniforms.uBolt.value.set(Math.random() * Math.PI * 2, Math.random() * 100);
        liveSky.strikes += 1;
      }
    }
    liveSky.uFlash.value = thunder > 0.02 && s.age < 1.2 ? Math.exp(-s.age * 5) * 0.9 : 0;
    if (ambient.current) ambient.current.intensity = ((ambient.current.userData.base as number | undefined) ?? 0.24) + liveSky.uFlash.value * 0.8;
  });

  return (
    <group name="sky-rig">
      <primitive object={dome.mesh} />
      <ambientLight ref={ambient} intensity={0.24} />
      <hemisphereLight ref={hemi} args={['#fff6dc', '#6f7d6d', 0.4]} />
      {/* Keyed by reach: the shadow camera's frustum is only read when the light is created. */}
      <directionalLight
        key={reach.extent}
        ref={key}
        name="sky-key"
        position={[60, 74, 35]}
        intensity={1.2}
        castShadow={quality !== 'lite'}
        shadow-mapSize-width={quality === 'high' ? 2048 : 1024}
        shadow-mapSize-height={quality === 'high' ? 2048 : 1024}
        shadow-bias={-0.00015}
        shadow-normalBias={0.02}
        shadow-camera-left={-reach.shadowHalf}
        shadow-camera-right={reach.shadowHalf}
        shadow-camera-top={reach.shadowHalf}
        shadow-camera-bottom={-reach.shadowHalf}
        shadow-camera-near={1}
        shadow-camera-far={sunDistance + reach.shadowHalf + 60}
      />
      <directionalLight ref={fill} intensity={0.42} />
      <directionalLight ref={rim} position={[0, 16, -50]} intensity={0.26} />
    </group>
  );
}
