import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSky } from './liveSky';
import type { RenderQuality, ShedLayout } from './shedLayout';
import { softSpot } from './softSpot';
import { useDisposal } from './structureHelpers';

/** Lights in the scene cost every surface a little, so a few share the row of bulbs between them. */
const LIGHTS: Record<RenderQuality, number> = { high: 3, balanced: 2, lite: 1 };
const OFF = new THREE.Color('#6d6a60');
const ON = new THREE.Color('#ffd79a').multiplyScalar(2.4);

/** A row of hanging bulbs down the middle of the shed; on in the evening, before dawn and in a dark storm (see skyState). */
export function ShedLamps({ layout, quality, shown }: { layout: ShedLayout; quality: RenderQuality; shown: boolean }) {
  const { halfLength, eavesHeight } = layout;
  const lights = useRef<THREE.Group>(null);
  const y = eavesHeight - 0.15;
  const bulbs = useMemo(() => {
    const count = Math.max(2, Math.min(24, Math.round((halfLength * 2) / 4)));
    return Array.from({ length: count }, (_, i) => -halfLength + ((i + 0.5) / count) * halfLength * 2);
  }, [halfLength]);
  const parts = useMemo(
    () => ({
      bulb: new THREE.SphereGeometry(0.055, 12, 10),
      cap: new THREE.ConeGeometry(0.16, 0.1, 16, 1, true),
      glow: new THREE.MeshBasicMaterial({ color: OFF.clone() }),
      halo: new THREE.SpriteMaterial({ map: softSpot(), color: '#ffc27a', blending: THREE.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false }),
      tin: new THREE.MeshStandardMaterial({ color: '#3f5a4c', roughness: 0.6, side: THREE.DoubleSide }),
    }),
    []
  );
  const items = useMemo(() => Object.values(parts), [parts]);
  useDisposal(items);
  const count = LIGHTS[quality];

  useFrame(() => {
    parts.glow.color.copy(OFF).lerp(ON, liveSky.lamps);
    parts.halo.opacity = liveSky.lamps * 0.5;
    // The number of lights never changes, only their strength: adding one would recompile every material.
    lights.current?.children.forEach((light) => {
      (light as THREE.PointLight).intensity = (shown ? liveSky.lamps : 0) * (quality === 'high' ? 9 : 11);
    });
  });

  return (
    <group name="shed-lamps" userData={{ bulbs: bulbs.length }}>
      {bulbs.map((z) => (
        <group key={z} visible={shown} position={[0, y, z]}>
          <mesh geometry={parts.bulb} material={parts.glow} />
          <mesh geometry={parts.cap} material={parts.tin} position={[0, 0.07, 0]} />
          <sprite material={parts.halo} scale={[1.5, 1.5, 1]} />
        </group>
      ))}
      <group ref={lights}>
        {Array.from({ length: count }, (_, i) => (
          <pointLight key={i} position={[0, y - 0.2, -halfLength + ((i + 0.5) / count) * halfLength * 2]} color="#ffc27a" intensity={0} decay={1.6} distance={Math.max(9, (halfLength * 2.6) / count + 5)} />
        ))}
      </group>
    </group>
  );
}
