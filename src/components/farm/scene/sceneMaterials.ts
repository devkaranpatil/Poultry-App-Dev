import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSky } from './liveSky';

/**
 * Animated materials: the landscape's trees and grass lean in the air, and the flock goes about its day.
 *
 * Thousands of blades are drawn as instanced meshes, so their motion is done in the vertex shader (no per-frame
 * matrix updates on the CPU). The mode patches the standard material:
 *  - sway:  plants lean in the air, more the higher the vertex is
 *  - flock: the birds' poses: stepping legs, head thrust, pecking, looking about and sitting, driven by the
 *           per-bird state the flock simulation writes each frame (see FLOCK below)
 */

/** One clock shared by every animated material; updated once per frame by useSceneClock. */
export const sceneTime = { value: 0 };

export function useSceneClock(enabled = true) {
  useFrame(({ clock }) => {
    if (enabled) sceneTime.value = clock.elapsedTime;
  });
}

export type MotionMode = 'sway' | 'flock';

interface MotionParams {
  /** sway: lean per metre of height. */
  amp?: number;
  /** sway: height (scene y) where leaning starts. */
  base?: number;
  /** flock: 1 lets the birds walk (a floor flock), 0 keeps them in place (cages). */
  walk?: number;
  /** flock: draw feather tips on the plumage. */
  feathers?: boolean;
}

const VERTEX_HEAD = /* glsl */ `
uniform float uTime;
uniform float uAmp;
uniform float uBase;
uniform float uWalk;
uniform float uWind;
float motionHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
`;

/** How the whole flock feels, written by BirdFlock: panting in the heat, and asleep. */
export const flockFeeling = { uHeat: { value: 0 }, uAsleep: { value: 0 } };

/** Per-bird state written each frame by the flock simulation (flockSim.ts), read by the flock shader. */
const FLOCK_HEAD = /* glsl */ `
uniform float uHeat;
uniform float uAsleep;
attribute vec4 aMotion; // seed, stride phase (radians), walking 0..1, pecking 0..1
attribute vec3 aPose;   // sitting 0..1, scratching 0..1, flapping 0..1
attribute float aWing;  // 1 on the wing feathers, 0 elsewhere (set in the hen's geometry)
`;

/**
 * One bird's pose, in its own model space (it faces +z and stands on y = 0, the neck about 21 cm up), before the
 * instance matrix places it. Where the bird is and which way it faces come from the simulation in the instance
 * matrix; the shader only bends the body: the legs swing in step with the distance walked (so the feet do not
 * slide) or rake back through the litter when scratching, the body rises and rolls a little with each stride, the
 * head thrusts forward and back as a chicken's does when walking, pecks while feeding and looks about otherwise, the
 * wings lift and beat when flapping, and a resting bird folds its legs and settles.
 */
const FLOCK = /* glsl */ `
    vec3 bird = transformed;
    float seed = aMotion.x;
    float gait = aMotion.y;
    float walking = aMotion.z * uWalk;
    float feeding = aMotion.w;
    float sit = aPose.x;
    float scratch = aPose.y;
    float flap = aPose.z;
    float birdTime = uTime + seed * 53.0;
    // Some birds feel the heat before others.
    float pant = smoothstep( seed * 0.55 + 0.1, seed * 0.55 + 0.4, uHeat ) * ( 1.0 - walking );

    // Legs: below the thighs, each side swings about its hip, the two half a stride apart; the foot in the air lifts.
    float leg = 1.0 - smoothstep( 0.06, 0.09, bird.y );
    float legSide = bird.x < 0.0 ? 0.0 : 3.14159265;
    // Scratching: each foot in turn rakes back through the litter, quick and hard, while the bird stands.
    float rake = scratch * ( 1.0 - walking ) * 0.75 * pow( max( sin( birdTime * 7.0 + legSide ), 0.0 ), 3.0 );
    float swing = ( sin( gait + legSide ) * 0.55 * walking + rake ) * leg;
    vec3 hip = vec3( 0.0, 0.1, 0.0 );
    vec3 fromHip = bird - hip;
    fromHip.yz = vec2( fromHip.y * cos( swing ) - fromHip.z * sin( swing ), fromHip.y * sin( swing ) + fromHip.z * cos( swing ) );
    bird = mix( bird, hip + fromHip, leg );
    bird.y += leg * walking * 0.018 * max( cos( gait + legSide ), 0.0 );

    // The body bobs twice a stride and rolls onto the standing leg.
    float upper = 1.0 - leg;
    bird.y += upper * walking * 0.01 * abs( sin( gait ) );
    bird.x += upper * walking * 0.006 * sin( gait ) * ( bird.y - 0.08 ) * 5.0;

    // The head and neck: everything forward of the breast and above the back.
    float head = smoothstep( 0.05, 0.12, bird.z ) * smoothstep( 0.19, 0.24, bird.y );
    float peck = feeding * pow( max( sin( birdTime * 5.5 ), 0.0 ), 6.0 ) * 1.05;
    float look = ( 1.0 - feeding ) * ( 1.0 - walking ) * ( 1.0 - uAsleep * sit ) * sin( birdTime * 1.1 ) * 0.6;
    // Panting is a quick shallow pulse of the head; asleep, the head sinks and turns back onto the shoulder.
    peck += pant * ( 0.10 + 0.045 * sin( birdTime * 19.0 ) ) - pant * 0.28;
    float tuck = uAsleep * sit;
    // Walking, the head holds still in the air then snaps forward: a sawtooth against the stride.
    float thrust = walking * ( fract( gait / 3.14159265 ) - 0.5 ) * 0.03;
    vec3 neck = vec3( 0.0, 0.21, 0.08 );
    vec3 fromNeck = bird - neck;
    float pitch = peck * head;
    fromNeck.yz = vec2( fromNeck.y * cos( pitch ) - fromNeck.z * sin( pitch ), fromNeck.y * sin( pitch ) + fromNeck.z * cos( pitch ) );
    float turn = ( look + tuck * ( seed < 0.5 ? -1.9 : 1.9 ) ) * head;
    fromNeck.xz = vec2( fromNeck.x * cos( turn ) + fromNeck.z * sin( turn ), -fromNeck.x * sin( turn ) + fromNeck.z * cos( turn ) );
    bird = neck + fromNeck;
    bird.z += head * thrust;
    bird.y -= head * tuck * 0.035;

    // Wings: lifted out from the shoulder and beaten, a stretch or the first strides of a run.
    float wingSide = bird.x < 0.0 ? -1.0 : 1.0;
    float beat = flap * ( 0.75 + 0.55 * sin( uTime * 26.0 + seed * 20.0 ) );
    vec2 shoulder = vec2( wingSide * 0.07, 0.23 );
    vec2 fromShoulder = bird.xy - shoulder;
    // In the heat the wings are held away from the body.
    float lift = aWing * ( beat + pant * 0.34 ) * wingSide;
    fromShoulder = vec2( fromShoulder.x * cos( lift ) - fromShoulder.y * sin( lift ), fromShoulder.x * sin( lift ) + fromShoulder.y * cos( lift ) );
    bird.xy = mix( bird.xy, shoulder + fromShoulder, aWing );

    // The tail flicks now and then.
    float tail = ( 1.0 - smoothstep( -0.16, -0.1, bird.z ) ) * smoothstep( 0.18, 0.22, bird.y );
    bird.x += tail * 0.012 * sin( birdTime * 9.0 ) * step( 0.92, fract( birdTime * 0.07 ) );

    // Resting: the legs fold under and the body settles onto the litter.
    bird.y = mix( bird.y, bird.y * 0.15 + 0.005, sit * leg );
    bird.y -= sit * upper * 0.075;

    vec4 mvPosition = vec4( bird, 1.0 );
    #ifdef USE_INSTANCING
      mvPosition = instanceMatrix * mvPosition;
    #endif
`;

/** Replacement for three's project_vertex chunk, one per mode. */
const PROJECT: Record<MotionMode, string> = {
  sway: /* glsl */ `
    vec4 mvPosition = vec4( transformed, 1.0 );
    #ifdef USE_INSTANCING
      mvPosition = instanceMatrix * mvPosition;
    #endif
    float swayLift = max( mvPosition.y - uBase, 0.0 ) * uAmp * uWind;
    mvPosition.x -= max( uWind - 1.0, 0.0 ) * swayLift * 0.25;
    mvPosition.x += sin( uTime * 0.9 + mvPosition.x * 1.7 + mvPosition.z * 1.3 ) * swayLift;
    mvPosition.z += cos( uTime * 0.7 + mvPosition.x * 1.1 + mvPosition.z * 1.9 ) * swayLift * 0.6;
    mvPosition = modelViewMatrix * mvPosition;
    gl_Position = projectionMatrix * mvPosition;
  `,
  flock: /* glsl */ `${FLOCK}
    mvPosition = modelViewMatrix * mvPosition;
    gl_Position = projectionMatrix * mvPosition;
  `,
};

/** Overlapping feather tips drawn over the plumage from its own shape, fading before they would shimmer in the distance. */
const FEATHERS = /* glsl */ `
#include <color_fragment>
{
  vec2 f = vec2( atan( vBird.x, vBird.y - 0.17 ) * 7.0, vBird.z * 62.0 - vBird.y * 26.0 );
  f.x += step( 1.0, mod( f.y, 2.0 ) ) * 0.5;
  vec2 tip = fract( f ) - vec2( 0.5, 0.0 );
  float edge = length( vec2( tip.x * 1.7, tip.y ) );
  float fade = 1.0 - smoothstep( 0.25, 0.8, max( fwidth( f.x ), fwidth( f.y ) ) );
  diffuseColor.rgb *= 1.0 + fade * ( smoothstep( 0.55, 0.95, edge ) * -0.26 + 0.07 );
  // Softer and paler down below, a little shine of oil on the back.
  diffuseColor.rgb *= mix( 0.86, 1.05, smoothstep( 0.09, 0.27, vBird.y ) );
}
`;

/** Standard material with a shader-driven motion. Shaders are shared per mode through the cache key. */
export function createMotionMaterial(
  mode: MotionMode,
  parameters: THREE.MeshStandardMaterialParameters,
  motion: MotionParams = {}
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial(parameters);
  patchMotion(material, mode, motion);
  return material;
}

/**
 * The matching shadow caster for a moving instanced mesh (set as its customDepthMaterial), so the shadows peck and
 * walk with the birds.
 */
export function createMotionDepthMaterial(mode: MotionMode, motion: MotionParams = {}): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patchMotion(material, mode, motion);
  return material;
}

function patchMotion(material: THREE.Material, mode: MotionMode, motion: MotionParams) {
  material.userData.motion = mode;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sceneTime;
    shader.uniforms.uAmp = { value: motion.amp ?? 0.03 };
    shader.uniforms.uBase = { value: motion.base ?? 0 };
    shader.uniforms.uWind = liveSky.uWind;
    if (mode === 'flock') Object.assign(shader.uniforms, flockFeeling);
    shader.uniforms.uWalk = { value: motion.walk ?? 1 };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}${mode === 'flock' ? FLOCK_HEAD : ''}`)
      .replace('#include <project_vertex>', PROJECT[mode]);
    if (motion.feathers) {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBird;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBird = position;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBird;').replace('#include <color_fragment>', FEATHERS);
    }
  };
  // uWalk is fixed per material; a floor flock and a caged flock keep separate programs.
  material.customProgramCacheKey = () => `motion-${mode}-${motion.walk ?? 1}-${motion.feathers ?? false}-${material.type}`;
}
