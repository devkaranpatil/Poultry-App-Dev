import { shaderIntersectFunction, shaderStructs } from 'three-mesh-bvh';
import { NOISE } from './liveSky';

/** What a surface is made of, kept in the whole part of a vertex's fourth colour number (its roughness is the rest). */
export const RayKind = { plain: 0, soil: 1, leaves: 2, roof: 3, litter: 4, glow: 5 } as const;
export type RayKind = (typeof RayKind)[keyof typeof RayKind];

export const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

/**
 * One light path per pixel: from the eye to a surface, there straight to the sun and one bulb through a shadow ray, then
 * on in a random direction, up to three surfaces deep. Everything is matt or a mirror, which is all a shed needs, and
 * keeps the shader small enough for an ordinary laptop's driver to build in seconds.
 */
export const TRACE_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
precision highp usampler2D;
precision highp isampler2D;
${shaderStructs}
${shaderIntersectFunction}
${NOISE}
varying vec2 vUv;
uniform BVH bvh;
uniform sampler2D uColors;
uniform sampler2D uNormals;
uniform samplerCube uSky;
uniform mat4 uCameraWorld;
uniform mat4 uInverseProjection;
uniform vec2 uSize;
uniform float uSeed;
uniform vec3 uSunDirection;
uniform vec3 uSunLight;
uniform vec4 uLamps[ 3 ];
uniform vec3 uLampLight;
uniform vec3 uHaze;
uniform vec2 uHazeRange;
uniform float uWetness;
/** 0 draws light; 1 the first surface's colour and 2 its slope and distance, which steer the smoothing. */
uniform int uGuide;

uint state;
float rnd() {
  state = state * 747796405u + 2891336453u;
  uint w = ( ( state >> ( ( state >> 28u ) + 4u ) ) ^ state ) * 277803737u;
  return float( ( w >> 22u ) ^ w ) / 4294967296.0;
}
vec3 around( vec3 n ) {
  float a = rnd() * 6.2831853; float z = rnd() * 2.0 - 1.0; float r = sqrt( max( 1.0 - z * z, 0.0 ) );
  return normalize( n * 1.0001 + vec3( r * cos( a ), r * sin( a ), z ) );
}
float leafAt( vec3 p ) {
  return wetNoise( p.xz * 1.6 + p.y * 1.1 ) * 0.4 + wetNoise( p.xz * 4.2 + p.y * 3.1 ) * 0.35 + wetNoise( p.zy * 9.0 + p.x * 2.0 ) * 0.25;
}
bool passes( vec4 paint, vec4 shape, vec3 p ) {
  if ( rnd() > shape.w ) return true;
  return floor( paint.w ) == 2.0 && leafAt( p ) < 0.42;
}
void main() {
  state = uint( gl_FragCoord.x ) * 1973u + uint( gl_FragCoord.y ) * 9277u + uint( uSeed ) * 26699u + 1u;
  rnd();
  vec2 ndc = ( gl_FragCoord.xy + vec2( rnd(), rnd() ) - 0.5 ) / uSize * 2.0 - 1.0;
  vec3 ro = ( uCameraWorld * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  vec4 far = uInverseProjection * vec4( ndc, 1.0, 1.0 );
  vec3 rd = normalize( ( uCameraWorld * vec4( far.xyz / far.w, 0.0 ) ).xyz );
  vec3 light = vec3( 0.0 );
  vec3 carry = vec3( 1.0 );
  float haze = 0.0;
  float travelled = 0.0;
  int surfaces = 0;
  bool found = false;
  for ( int i = 0; i < 8; i ++ ) {
    uvec4 face = uvec4( 0u ); vec3 flat3 = vec3( 0.0, 1.0, 0.0 ); vec3 bary = vec3( 0.0 ); float side = 1.0; float dist = 0.0;
    if ( ! bvhIntersectFirstHit( bvh, ro, rd, face, flat3, bary, side, dist ) ) {
      if ( uGuide == 0 ) light += carry * textureCube( uSky, rd ).rgb;
      break;
    }
    vec3 p = ro + rd * dist;
    travelled += dist;
    vec4 paint = textureSampleBarycoord( uColors, bary, face.xyz );
    vec4 shape = textureSampleBarycoord( uNormals, bary, face.xyz );
    if ( passes( paint, shape, p ) ) { ro = p + rd * 0.002; continue; }
    if ( surfaces == 0 ) haze = smoothstep( uHazeRange.x, uHazeRange.y, travelled );
    surfaces ++;
    vec3 n = normalize( shape.xyz );
    if ( dot( n, rd ) > 0.0 ) n = -n;
    vec3 geo = dot( flat3, rd ) > 0.0 ? -flat3 : flat3;
    float kind = floor( paint.w );
    float rough = fract( paint.w );
    vec3 albedo = paint.rgb;
    if ( kind == 5.0 ) { light += carry * albedo * 1.4; if ( uGuide == 1 ) light = vec3( 1.0 ); found = true; break; }
    float pool = 0.0;
    float soak = uWetness * smoothstep( 0.0, 0.3, geo.y );
    if ( kind == 1.0 ) {
      // Bent by a second noise, so the pools have wandering shores and not the noise's square grid.
      vec2 q = p.xz + 1.8 * vec2( wetNoise( p.xz * 0.45 + 7.0 ), wetNoise( p.zx * 0.45 + 19.0 ) );
      float lie = wetNoise( mat2( 0.8, 0.6, -0.6, 0.8 ) * q * 0.3 ) * 0.72 + wetNoise( q * 1.1 ) * 0.2 + wetNoise( p.xz * 4.0 ) * 0.08;
      pool = smoothstep( 0.68, 0.76, lie ) * smoothstep( 0.35, 1.0, soak );
      float near = 1.0 - smoothstep( 12.0, 45.0, travelled );
      albedo *= 0.80 + near * ( 0.16 * wetNoise( p.xz * 22.0 ) + 0.18 * wetNoise( p.xz * 5.5 + 3.0 ) ) + 0.22 * ( wetNoise( p.xz * 0.5 ) * 0.6 + wetNoise( p.xz * 0.11 ) * 0.4 );
      albedo *= mix( 1.0, 0.68, soak ) * mix( 1.0, 0.5, pool );
    } else if ( kind == 2.0 ) {
      albedo *= 0.55 + 1.45 * leafAt( p );
    } else if ( kind == 3.0 ) {
      n = normalize( n + vec3( 0.0, 0.0, cos( p.z * 52.36 ) * 0.55 ) );
      albedo *= mix( 1.0, 0.75, soak );
      rough = mix( rough, 0.2, soak );
    } else if ( kind == 4.0 ) {
      albedo *= 0.72 + 0.5 * wetNoise( p.xz * 34.0 ) * wetNoise( p.zx * vec2( 61.0, 23.0 ) ) + 0.16 * wetNoise( p.xz * 2.0 );
    }
    if ( uGuide > 0 ) {
      light = uGuide == 1 ? min( albedo, vec3( 0.92 ) ) : vec3( n.xz, min( travelled, 400.0 ) * 0.05 );
      if ( pool > 0.5 && uGuide == 1 ) light = vec3( 0.5 );
      found = true;
      break;
    }
    // Mirror or matt, by chance: pools and wet or smooth surfaces reflect more at a glancing angle.
    float edge = pow( 1.0 - max( dot( n, -rd ), 0.0 ), 5.0 );
    float shine = max( ( 1.0 - rough ) * ( 0.04 + 0.8 * edge ) * step( rough, 0.75 ), pool * ( 0.12 + 0.85 * edge ) );
    ro = p + geo * 0.003;
    if ( rnd() < shine ) {
      rd = reflect( rd, pool > 0.5 ? vec3( 0.0, 1.0, 0.0 ) : normalize( n + ( vec3( rnd(), rnd(), rnd() ) - 0.5 ) * rough * 0.7 ) );
      if ( dot( rd, geo ) <= 0.0 ) break;
    } else {
      carry *= min( albedo, vec3( 0.92 ) );
      // Straight to one light, a little spread so shadows soften with distance: the sun, or one of the bulbs.
      bool bulb = uLampLight.r > 0.001 && rnd() < 0.5;
      vec3 to; vec3 strength; float reach = 1.0e6;
      if ( bulb ) {
        vec4 lamp = uLamps[ int( min( rnd() * 3.0, 2.0 ) ) ];
        vec3 d = lamp.xyz + ( vec3( rnd(), rnd(), rnd() ) - 0.5 ) * 0.14 - ro;
        reach = length( d ); to = d / reach;
        strength = uLampLight * lamp.w * 6.0 / max( reach * reach, 0.25 );
      } else {
        to = normalize( uSunDirection + ( vec3( rnd(), rnd(), rnd() ) - 0.5 ) * 0.022 );
        strength = uSunLight * ( uLampLight.r > 0.001 ? 2.0 : 1.0 );
      }
      float facing = dot( n, to );
      if ( kind == 2.0 ) facing = abs( facing ) * 0.8 + 0.1;
      if ( facing > 0.0 && ( dot( geo, to ) > 0.0 || kind == 2.0 ) ) {
        uvec4 f2 = uvec4( 0u ); vec3 n2 = vec3( 0.0 ); vec3 b2 = vec3( 0.0 ); float s2 = 1.0; float d2 = 0.0;
        bool blocked = bvhIntersectFirstHit( bvh, ro, to, f2, n2, b2, s2, d2 ) && d2 < reach;
        if ( blocked ) blocked = ! passes( textureSampleBarycoord( uColors, b2, f2.xyz ), textureSampleBarycoord( uNormals, b2, f2.xyz ), ro + to * d2 );
        if ( ! blocked ) light += carry * strength * facing;
      }
      rd = around( n );
      if ( dot( rd, geo ) <= 0.0 ) rd = reflect( rd, geo );
    }
    if ( surfaces >= 4 ) break;
  }
  if ( uGuide > 0 ) {
    if ( ! found ) light = uGuide == 1 ? vec3( 1.0 ) : vec3( 0.0, 0.0, 40.0 );
    gl_FragColor = vec4( light, 1.0 );
    return;
  }
  light = mix( min( light, vec3( 8.0 ) ), uHaze, haze );
  // The square of the brightness is summed too: it tells the smoothing how unsure each pixel still is.
  float level = dot( light, vec3( 0.3, 0.6, 0.1 ) );
  gl_FragColor = vec4( light, level * level );
}`;

/**
 * Smooths what noise is left. The light is divided by the surface's own colour first and multiplied back at the end, so
 * patterns stay sharp; neighbours count only when they lie on the same surface and differ by no more than the pixel's own noise. Run a few times
 * with the taps further apart each time.
 */
export const SMOOTH_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uLight;
uniform sampler2D uPaint;
uniform sampler2D uShape;
uniform float uStep;
uniform float uSamples;
uniform bool uFirst;
/** Light without the surface colour, and in alpha how uncertain its brightness is. */
vec4 lightAt( ivec2 p ) {
  vec4 l = texelFetch( uLight, p, 0 );
  if ( ! uFirst ) return l;
  vec4 c = texelFetch( uPaint, p, 0 );
  vec3 paint = max( c.rgb / max( c.a, 1.0 ), vec3( 0.02 ) );
  vec3 mean = l.rgb / uSamples;
  float level = dot( mean, vec3( 0.3, 0.6, 0.1 ) );
  float tint = dot( paint, vec3( 0.3, 0.6, 0.1 ) );
  return vec4( mean / paint, max( l.a / uSamples - level * level, 0.0 ) / uSamples / ( tint * tint ) );
}
vec3 shapeAt( ivec2 p ) { vec4 s = texelFetch( uShape, p, 0 ); return s.rgb / max( s.a, 1.0 ); }
float bright( vec3 c ) { return dot( c, vec3( 0.3, 0.6, 0.1 ) ); }
void main() {
  ivec2 size = textureSize( uLight, 0 );
  ivec2 at = ivec2( gl_FragCoord.xy );
  vec4 own = lightAt( at );
  vec3 shape = shapeAt( at );
  // One pixel's own noise is itself a rough guess, so it is taken with its neighbours'.
  float unsure = 0.0;
  float level = 0.0;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
    vec4 l = lightAt( clamp( at + ivec2( x, y ), ivec2( 0 ), size - 1 ) );
    unsure += l.a / 9.0;
    level += bright( l.rgb ) / 9.0;
  }
  float give = 3.0 * sqrt( unsure ) + 0.01 * level + 1.0e-4;
  vec3 sum = own.rgb;
  float noise = own.a;
  float weight = 1.0;
  for ( int y = -2; y <= 2; y ++ ) for ( int x = -2; x <= 2; x ++ ) {
    if ( x == 0 && y == 0 ) continue;
    ivec2 p = at + ivec2( x, y ) * int( uStep );
    if ( any( lessThan( p, ivec2( 0 ) ) ) || any( greaterThanEqual( p, size ) ) ) continue;
    vec4 l = lightAt( p );
    vec3 d = shapeAt( p ) - shape;
    float w = exp( - float( x * x + y * y ) * 0.25 - dot( d.xy, d.xy ) * 24.0 - abs( d.z ) / ( 0.02 * uStep * ( 0.3 + shape.z ) ) - abs( bright( l.rgb ) - level ) / give );
    sum += l.rgb * w;
    noise += l.a * w * w;
    weight += w;
  }
  gl_FragColor = vec4( sum / weight, noise / ( weight * weight ) );
}`;

/** Puts the surface colours back and tones the picture like the live view. */
export const SHOW_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uLight;
uniform sampler2D uPaint;
void main() {
  vec4 c = texture2D( uPaint, vUv );
  gl_FragColor = vec4( texture2D( uLight, vUv ).rgb * max( c.rgb / max( c.a, 1.0 ), vec3( 0.02 ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
