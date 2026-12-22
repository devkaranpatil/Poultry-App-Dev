import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/** The camera's lens: glow round bright light, shafts from the sun, colour fringes when moving fast, grade and grain. */

const LENS = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uWarp: { value: 0 },
    uSunAt: { value: new THREE.Vector3(0.5, 0.5, 0) },
    uAspect: { value: 1.6 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uWarp; uniform vec3 uSunAt; uniform float uAspect; varying vec2 vUv;
    float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot( c * vec2( uAspect, 1.0 ), c * vec2( uAspect, 1.0 ) );
      // Barrel bend and a rolling heat shimmer while the camera dives in.
      vec2 uv = vUv + c * r2 * uWarp * -0.22;
      uv += vec2( sin( uv.y * 26.0 + uTime * 5.0 ), cos( uv.x * 22.0 - uTime * 4.0 ) ) * 0.0035 * uWarp;
      vec2 shift = c * ( 0.0016 + r2 * 0.006 + uWarp * 0.026 );
      float jitter = hash( vUv * 913.0 + fract( uTime ) );
      vec3 col = vec3( 0.0 );
      vec3 weight = vec3( 0.0 );
      for ( int i = 0; i < 6; i ++ ) {
        float t = ( float( i ) + jitter ) / 6.0;
        vec3 w = vec3( smoothstep( 0.4, 1.0, t ), 1.0 - abs( t - 0.5 ) * 2.0, smoothstep( 0.6, 0.0, t ) ) + 0.02;
        col += texture2D( tDiffuse, uv + shift * ( t * 2.0 - 1.0 ) ).rgb * w;
        weight += w;
      }
      col /= weight;
      // Shafts: march towards the sun and gather only what is bright.
      if ( uSunAt.z > 0.01 ) {
        vec2 stepTo = ( uSunAt.xy - uv ) / 14.0 * 0.85;
        vec2 at = uv + stepTo * jitter;
        vec3 shafts = vec3( 0.0 );
        float decay = 1.0;
        for ( int i = 0; i < 14; i ++ ) {
          vec3 s = texture2D( tDiffuse, clamp( at, 0.0, 1.0 ) ).rgb;
          shafts += s * smoothstep( 0.9, 3.0, max( s.r, s.g ) ) * decay;
          decay *= 0.92;
          at += stepTo;
        }
        col += min( shafts / 14.0, 1.4 ) * vec3( 1.0, 0.78, 0.5 ) * 0.30 * uSunAt.z;
      }
      // Grade: forest in the shadows, straw in the lights.
      col = pow( col, vec3( 1.09 ) ) * 1.06;
      float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
      col = mix( vec3( l ), col, 0.93 );
      col *= mix( vec3( 0.86, 1.03, 0.97 ), vec3( 1.05, 1.0, 0.90 ), smoothstep( 0.02, 0.65, l ) );
      col *= 1.0 - 0.62 * smoothstep( 0.18, 1.15, r2 );
      col += ( hash( vUv * 1371.0 + fract( uTime * 1.7 ) ) - 0.5 ) * 0.022 * ( 0.35 + l );
      gl_FragColor = vec4( max( col, 0.0 ), 1.0 );
    }`,
};

/** One invalid pixel would be smeared over the whole picture by the glow, so any are cleared before it runs. */
const CLEAN = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: LENS.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() {
      vec4 c = texture2D( tDiffuse, vUv );
      float sum = c.r + c.g + c.b;
      gl_FragColor = sum >= 0.0 && sum < 1000.0 ? vec4( min( c.rgb, vec3( 24.0 ) ), 1.0 ) : vec4( 0.0, 0.0, 0.0, 1.0 );
    }`,
};

export function createLens(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(gl, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.75, 1);
  const lens = new ShaderPass(LENS);
  const passes = [new RenderPass(scene, camera), new ShaderPass(CLEAN), bloom, lens, new OutputPass()];
  passes.forEach((pass) => composer.addPass(pass));
  const uniforms = lens.uniforms as typeof LENS.uniforms;
  return {
    uniforms,
    bloom,
    render: (delta: number) => composer.render(delta),
    resize(width: number, height: number, ratio: number) {
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      // The glow is soft anyway: half size is indistinguishable and four times cheaper.
      bloom.setSize((width * ratio) / 2, (height * ratio) / 2);
      uniforms.uAspect.value = width / height;
    },
    dispose() {
      passes.forEach((pass) => pass.dispose());
      composer.dispose();
    },
  };
}
