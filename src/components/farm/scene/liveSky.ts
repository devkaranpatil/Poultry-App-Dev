import * as THREE from 'three';

/**
 * What the sky is doing right now, shared by every material that answers to it: SkyRig writes it once a frame, and the
 * land, roofs, grass, rain and hens read it. Uniform objects, so a shader can hold them directly.
 */
export const liveSky = {
  uWet: { value: 0 },
  uRain: { value: 0 },
  uWind: { value: 0.6 },
  uSkyLow: { value: new THREE.Color('#dfe7ea') },
  uSkyHigh: { value: new THREE.Color('#3d83c4') },
  /** Lightning, 1 at the strike and fading. */
  uFlash: { value: 0 },
  shade: 1,
  daylight: 1,
  lamps: 0,
  /** Counts lightning strikes, so the flock can start at each one once. */
  strikes: 0,
};

const LAND_VERTEX = (sway: boolean) => /* glsl */ `
#include <project_vertex>
vec4 landWorld = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  landWorld = instanceMatrix * landWorld;
#endif
landWorld = modelMatrix * landWorld;
${
  sway
    ? `// The crown leans and shivers in the wind, more the higher up.
float gust = sin( uLandTime * 0.8 + landWorld.x * 0.13 + landWorld.z * 0.09 );
float reach = max( landWorld.y - 0.8, 0.0 ) * 0.011 * uWind;
landWorld.x += ( gust - max( uWind - 1.0, 0.0 ) * 0.7 ) * reach;
landWorld.z += sin( uLandTime * 2.3 + landWorld.x * 1.7 ) * reach * 0.35;
mvPosition = viewMatrix * landWorld;
gl_Position = projectionMatrix * mvPosition;`
    : ''
}
vLandWorld = landWorld.xyz;`;

/** What a piece of land is covered in: leaves break up their own outline, fields have rows, hills have scrub and rock. */
const COVER = {
  leaves: /* glsl */ `
    float clump = wetNoise( vLandWorld.xz * 1.6 + vLandWorld.y * 1.1 );
    float leaf = clump * 0.4 + wetNoise( vLandWorld.xz * 4.2 + vLandWorld.y * 3.1 ) * 0.35 + wetNoise( vLandWorld.zy * 9.0 + vLandWorld.x * 2.0 ) * 0.25;
    float nearby = 1.0 - smoothstep( 90.0, 190.0, length( vViewPosition ) );
    float rim = 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
    if ( nearby > 0.0 && leaf < mix( 0.16, 0.92, smoothstep( 0.35, 1.0, rim ) ) * nearby ) discard;
    diffuseColor.rgb *= mix( 1.0, 0.55 + 1.45 * leaf, 0.35 + 0.65 * nearby );
    diffuseColor.rgb += vec3( 0.05, 0.06, 0.0 ) * smoothstep( 0.62, 0.85, leaf ) * nearby;`,
  field: /* glsl */ `
    float row = 0.5 + 0.5 * sin( vLandWorld.x * 7.4 + sin( vLandWorld.z * 0.21 ) * 0.7 );
    float plain = smoothstep( 20.0, 95.0, length( vViewPosition ) );
    diffuseColor.rgb *= mix( 0.62 + 0.55 * smoothstep( 0.25, 0.8, row + ( wetNoise( vLandWorld.xz * 6.0 ) - 0.5 ) * 0.7 ), 0.95, plain ) * ( 0.88 + 0.24 * wetNoise( vLandWorld.xz * 0.4 ) );`,
  far: /* glsl */ `
    float scrub = wetNoise( vLandWorld.xz * 0.16 + vLandWorld.y * 0.1 ) * 0.6 + wetNoise( vLandWorld.xz * 0.55 + vLandWorld.y * 0.42 ) * 0.4;
    diffuseColor.rgb *= 0.74 + 0.5 * scrub;`,
} as const;

/** Adds the close detail of leaves, crops or hillside to a land material, keeping any patch it already has. */
export function landCover(material: THREE.MeshStandardMaterial, cover: keyof typeof COVER, time: { value: number }) {
  const before = material.onBeforeCompile;
  const beforeKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { uWind: liveSky.uWind, uLandTime: time });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;\nuniform float uLandTime;\nvarying vec3 vLandWorld;')
      .replace('#include <project_vertex>', LAND_VERTEX(cover === 'leaves'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLandWorld;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COVER[cover]}`);
  };
  material.customProgramCacheKey = () => `${cover === 'far' ? beforeKey() : ''}land-${cover}`;
  return material;
}

export const NOISE = /* glsl */ `
float wetHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float wetNoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( wetHash( i ), wetHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( wetHash( i + vec2( 0.0, 1.0 ) ), wetHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
`;

/**
 * Makes a standard material darken, shine and mirror the sky as it gets wet. `puddles` lets water stand in the low
 * spots, ringed by falling drops; a roof only shines.
 */
export function wetSurface(material: THREE.MeshStandardMaterial, puddles: boolean, time: { value: number }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uWet: liveSky.uWet, uRain: liveSky.uRain, uSkyLow: liveSky.uSkyLow, uSkyHigh: liveSky.uSkyHigh, uWetTime: time });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetWorld;\nvarying float vWetUp;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 wetWorld = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          wetWorld = instanceMatrix * wetWorld;
        #endif
        vWetWorld = ( modelMatrix * wetWorld ).xyz;
        vWetUp = normalize( mat3( modelMatrix ) * objectNormal ).y;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWetWorld;\nvarying float vWetUp;\nuniform float uWet;\nuniform float uRain;\nuniform float uWetTime;\nuniform vec3 uSkyLow;\nuniform vec3 uSkyHigh;\n${NOISE}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Only what faces the sky gets wet: the underside of a roof stays dry.
        float soak = uWet * smoothstep( 0.0, 0.3, vWetUp );
        float pool = 0.0;
        ${
          puddles
            ? `float lie = wetNoise( vWetWorld.xz * 0.34 ) * 0.7 + wetNoise( vWetWorld.xz * 1.3 ) * 0.3;
        pool = smoothstep( 0.70, 0.755, lie ) * smoothstep( 0.35, 1.0, soak ) * ( 1.0 - smoothstep( 60.0, 110.0, length( vWetWorld.xz ) ) );`
            : ''
        }
        diffuseColor.rgb *= mix( 1.0, 0.68, soak ) * mix( 1.0, 0.5, pool );
        ${
          puddles
            ? `// Soil close to: clods, gravel and drifts of dust; further off only the broad drifts, so it does not shimmer.
        float far = length( vViewPosition );
        float grain = wetNoise( vWetWorld.xz * 22.0 ) * ( 1.0 - smoothstep( 8.0, 26.0, far ) );
        float clod = wetNoise( vWetWorld.xz * 5.5 + 3.0 ) * ( 1.0 - smoothstep( 25.0, 70.0, far ) );
        float drift = wetNoise( vWetWorld.xz * 0.5 ) * 0.6 + wetNoise( vWetWorld.xz * 0.11 ) * 0.4;
        diffuseColor.rgb *= 0.80 + 0.16 * grain + 0.18 * clod + 0.22 * drift;
        float stone = smoothstep( 0.86, 0.9, wetNoise( vWetWorld.xz * 7.0 + 40.0 ) ) * ( 1.0 - smoothstep( 14.0, 32.0, far ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.38, 0.33 ) * diffuseColor.r * 1.9, stone * 0.3 );`
            : `// A working roof: faint streaks of dirt running down the slope.
        float streak = wetNoise( vec2( vWetWorld.z * 3.1, vWetWorld.x * 0.35 ) ) * 0.6 + wetNoise( vWetWorld.xz * 0.7 ) * 0.4;
        diffuseColor.rgb *= mix( 1.0, 0.86 + 0.2 * streak, step( 0.05, vWetUp ) );`
        }
        roughnessFactor = mix( roughnessFactor, ${puddles ? '0.62' : '0.2'}, soak );
        roughnessFactor = mix( roughnessFactor, 0.06, pool );`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        ${
          puddles
            ? `if ( pool > 0.01 && uRain > 0.01 ) {
          vec2 cell = vWetWorld.xz * 2.6; vec2 id = floor( cell );
          float beat = fract( uWetTime * 1.3 + wetHash( id ) );
          vec2 off = fract( cell ) - 0.5;
          float ring = sin( ( length( off ) - beat * 0.5 ) * 42.0 ) * smoothstep( 0.5, 0.0, length( off ) ) * ( 1.0 - beat );
          normal = normalize( normal + ( viewMatrix * vec4( off.x, 0.0, off.y, 0.0 ) ).xyz * ring * 0.9 * uRain * pool );
        }`
            : ''
        }`
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 wetEye = normalize( vViewPosition );
        float wetEdge = pow( 1.0 - clamp( dot( normal, wetEye ), 0.0, 1.0 ), 4.0 );
        vec3 wetUp = ( vec4( reflect( -wetEye, normal ), 0.0 ) * viewMatrix ).xyz;
        vec3 wetSky = mix( uSkyLow, uSkyHigh, smoothstep( 0.0, 0.6, wetUp.y ) );
        outgoingLight = mix( outgoingLight, wetSky, max( soak * wetEdge * ${puddles ? '0.18' : '0.45'}, pool * ( 0.16 + 0.78 * wetEdge ) ) );
        #include <opaque_fragment>`
      );
  };
  material.customProgramCacheKey = () => `wet-${puddles}`;
  return material;
}
