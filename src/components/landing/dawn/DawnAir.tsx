import { useMemo } from 'react';
import * as THREE from 'three';
import { useDisposal } from '@/components/farm/scene/structureHelpers';
import { SHED, dawn, groundAt, seeded } from './dawnShared';

/** What hangs in the air: beams through the open roof, drifting mist, and dust and husk rising in the warm light. */

const BEAM = {
  vertex: 'varying vec2 vUv; varying vec3 vAt; void main() { vUv = uv; vec4 w = modelMatrix * vec4( position, 1.0 ); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragment: /* glsl */ `
    uniform float uTime; uniform float uOpen; uniform float uInside; uniform sampler2D uSurface; varying vec2 vUv; varying vec3 vAt;
    void main() {
      float drift = texture2D( uSurface, vec2( vAt.x * 0.05 + vAt.z * 0.09, vAt.y * 0.035 - uTime * 0.010 ) ).a;
      float streak = texture2D( uSurface, vec2( ( vUv.x - 0.5 ) * 0.55 / ( 0.45 + vUv.y ) + vAt.z * 0.21, uTime * 0.004 ) ).b;
      float side = smoothstep( 0.0, 0.32, vUv.x ) * smoothstep( 1.0, 0.68, vUv.x );
      float fall = pow( clamp( 1.0 - vUv.y, 0.0, 1.0 ), 1.7 ) * smoothstep( 0.0, 0.05, vUv.y );
      float close = smoothstep( 2.0, 9.0, distance( vAt, cameraPosition ) );
      float a = side * fall * ( 0.35 + 1.1 * drift ) * smoothstep( 0.25, 0.75, streak ) * close * ( 0.055 + 0.15 * uOpen ) * ( 1.0 - 0.72 * uInside );
      gl_FragColor = vec4( vec3( 1.0, 0.66, 0.30 ) * a, 1.0 );
    }`,
};

const MIST = {
  vertex: /* glsl */ `
    attribute vec4 aMist; uniform float uTime; varying vec2 vUv; varying float vSeed; varying float vFar;
    void main() {
      vUv = uv; vSeed = aMist.w;
      vec3 at = instanceMatrix[3].xyz; at.x += sin( uTime * 0.05 + aMist.w * 30.0 ) * 3.0;
      vec4 mv = viewMatrix * vec4( at, 1.0 );
      vFar = -mv.z;
      mv.xy += position.xy * aMist.xy;
      gl_Position = projectionMatrix * mv;
    }`,
  fragment: /* glsl */ `
    uniform float uTime; uniform sampler2D uSurface; uniform vec3 uHazeFar; uniform vec3 uHazeSun; varying vec2 vUv; varying float vSeed; varying float vFar;
    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      float n = texture2D( uSurface, vUv * vec2( 0.55, 0.28 ) + vec2( uTime * 0.006 + vSeed, vSeed * 3.0 ) ).a;
      float a = smoothstep( 1.0, 0.1, length( p ) ) * smoothstep( 0.32, 0.78, n ) * smoothstep( 4.0, 16.0, vFar ) * 0.4;
      gl_FragColor = vec4( mix( uHazeFar, uHazeSun, 0.38 ), a );
    }`,
};

const DUST = {
  vertex: /* glsl */ `
    attribute vec4 aDust; uniform float uTime; uniform float uOpen; uniform float uScale; varying float vA;
    void main() {
      float life = fract( aDust.w + uTime * ( 0.012 + aDust.z * 0.022 ) );
      vec3 at = position;
      float reach = mix( 2.6, 9.0, uOpen );
      at.y = 0.3 + life * reach + aDust.x * 0.4;
      at.x = at.x * ( 1.0 + life * 0.5 ) + sin( uTime * 0.5 + aDust.w * 40.0 ) * 0.35;
      at.z += cos( uTime * 0.4 + aDust.z * 40.0 ) * 0.35;
      vec4 mv = viewMatrix * vec4( at, 1.0 );
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min( 26.0, uScale * ( 0.010 + aDust.y * 0.026 ) / max( 0.3, -mv.z ) );
      vA = smoothstep( 0.0, 0.12, life ) * smoothstep( 1.0, 0.55, life ) * ( 0.35 + 0.65 * abs( sin( uTime * 0.8 + aDust.w * 60.0 ) ) ) * smoothstep( 0.25, 1.2, -mv.z );
    }`,
  fragment: 'varying float vA; void main() { float d = length( gl_PointCoord - 0.5 ); gl_FragColor = vec4( vec3( 1.3, 0.78, 0.32 ) * smoothstep( 0.5, 0.05, d ) * vA, 1.0 ); }',
};

export function DawnAir({ surface }: { surface: THREE.Texture }) {
  const built = useMemo(() => {
    const uniforms = { ...dawn, uSurface: { value: surface } };
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const;
    const beam = new THREE.ShaderMaterial({ uniforms, vertexShader: BEAM.vertex, fragmentShader: BEAM.fragment, side: THREE.DoubleSide, ...add });
    const mistMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: MIST.vertex, fragmentShader: MIST.fragment, transparent: true, depthWrite: false, fog: false });
    const dustMaterial = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uScale: { value: 900 } }, vertexShader: DUST.vertex, fragmentShader: DUST.fragment, ...add });

    const random = seeded(33);
    const quad = new THREE.PlaneGeometry(1, 1);
    const count = 46;
    const mist = new THREE.InstancedMesh(quad.clone(), mistMaterial, count);
    const size = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const a = Math.PI * (0.65 + random() * 1.35);
      const r = 13 + random() * 62;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const w = 12 + r * 0.42 * (0.6 + random());
      mist.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, groundAt(x, z) + 0.6 + random() * 2, z));
      size.set([w, w * 0.2, 0, random()], i * 4);
    }
    mist.geometry.setAttribute('aMist', new THREE.InstancedBufferAttribute(size, 4));
    mist.frustumCulled = false;
    mist.renderOrder = 2;

    const motes = 900;
    const at = new Float32Array(motes * 3);
    const dust = new Float32Array(motes * 4);
    for (let i = 0; i < motes; i += 1) {
      at.set([(random() * 2 - 1) * SHED.halfWidth * 0.95, 0, (random() * 2 - 1) * SHED.halfLength * 0.98], i * 3);
      dust.set([random(), random() ** 3, random(), random()], i * 4);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geometry.setAttribute('aDust', new THREE.BufferAttribute(dust, 4));
    const points = new THREE.Points(geometry, dustMaterial);
    points.frustumCulled = false;
    points.renderOrder = 4;
    return { beam, mist, points, quad, disposables: [beam, mistMaterial, dustMaterial, quad, mist.geometry, geometry] };
  }, [surface]);
  useDisposal(built.disposables);
  return (
    <group name="dawn-air">
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} geometry={built.quad} material={built.beam} position={[0, 6.4, -5.6 + i * 1.4]} rotation-y={(i % 3) * 0.18 - 0.18} scale={[9.5, 9.6, 1]} renderOrder={3} />
      ))}
      {[-2, 0, 2].map((x) => (
        <mesh key={x} geometry={built.quad} material={built.beam} position={[x, 6.2, 0]} rotation-y={Math.PI / 2} scale={[15, 9.2, 1]} renderOrder={3} />
      ))}
      <primitive object={built.mist} />
      <primitive object={built.points} />
    </group>
  );
}
