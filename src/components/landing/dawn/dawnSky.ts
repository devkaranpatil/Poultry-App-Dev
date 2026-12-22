import * as THREE from 'three';
import { dawn } from './dawnShared';

/** The sky at dawn: a haze that thickens to the horizon, thin lit cloud and the sun. */
const SKY = {
  vertex: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4( mat3( modelViewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }',
  fragment: /* glsl */ `
    uniform float uTime; uniform vec3 uSun; uniform vec3 uHazeFar; uniform vec3 uHazeSun; uniform sampler2D uSurface;
    varying vec3 vDir;
    void main() {
      vec3 d = normalize( vDir );
      float up = max( d.y, 0.0 );
      float toSun = max( dot( d, uSun ), 0.0 );
      vec3 top = vec3( 0.030, 0.070, 0.075 );
      vec3 mid = vec3( 0.20, 0.265, 0.235 );
      vec3 c = mix( mix( uHazeFar, mid, smoothstep( 0.0, 0.16, up ) ), top, smoothstep( 0.10, 0.70, up ) );
      c = mix( c, uHazeSun, pow( toSun, 5.0 ) * ( 1.0 - smoothstep( 0.0, 0.75, up ) ) );
      // Thin high cloud, lit from beneath.
      vec2 uv = d.xz / ( up + 0.22 );
      float cloud = texture2D( uSurface, uv * 0.10 + uTime * 0.0012 ).a * 0.65 + texture2D( uSurface, uv * vec2( 0.16, 0.42 ) - uTime * 0.0008 ).a * 0.35;
      cloud = smoothstep( 0.50, 0.72, cloud ) * smoothstep( 0.02, 0.22, up );
      c = mix( c, mix( vec3( 0.24, 0.26, 0.23 ), vec3( 0.95, 0.52, 0.24 ), pow( toSun, 2.0 ) ), cloud * 0.55 );
      c += vec3( 1.0, 0.66, 0.30 ) * ( pow( toSun, 120.0 ) * 0.3 + pow( toSun, 2600.0 ) * 6.0 );
      gl_FragColor = vec4( c, 1.0 );
    }`,
};

export function skyMaterial(surface: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ uniforms: { ...dawn, uSurface: { value: surface } }, vertexShader: SKY.vertex, fragmentShader: SKY.fragment, side: THREE.BackSide, depthWrite: false, fog: false });
}
