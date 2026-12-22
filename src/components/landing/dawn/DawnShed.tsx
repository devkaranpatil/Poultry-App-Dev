import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BirdFlock, LITTER_TOP } from '@/components/farm/scene/ShedInterior';
import { bellDrinkerGeometry, tubeFeederGeometry } from '@/components/farm/scene/fittingGeometry';
import { buildInteriorLayout, buildShedLayout } from '@/components/farm/scene/shedLayout';
import { createMeshMaterial } from '@/components/farm/scene/shedMaterials';
import { metrePlane, useDisposal } from '@/components/farm/scene/structureHelpers';
import { SHED, TRIPLANAR, dawn, dawnMaterial, seeded } from './dawnShared';

/**
 * The shed: laterite blocks with light in their joints, posts and trusses, wind-moved curtains, and a roof of separate
 * corrugated sheets that lift off to show the flock inside.
 */

const { halfWidth: HW, halfLength: HL, eaves: EAVES, ridge: RIDGE, plinth: PLINTH, wall: WALL } = SHED;
const OVERHANG = 0.85;
const RISE = (RIDGE - EAVES) / HW;
const PITCH = Math.atan(RISE);
const SLOPE = (HW + OVERHANG) / Math.cos(PITCH);
const DOOR = 0.75;
const SEAM = new THREE.Color(1.75, 0.62, 0.13);
const BULBS = [-4.6, -1.5, 1.6, 4.7];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A corrugated sheet: 80 mm waves across, lying in x (down the slope) and z (across). */
function sheetGeometry(width: number, length: number): THREE.BufferGeometry {
  const waves = Math.round(width / 0.08);
  const geometry = new THREE.PlaneGeometry(length, width, 3, waves * 8).rotateX(-Math.PI / 2);
  const p = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 1) p.setY(i, Math.cos((p.getZ(i) / width) * waves * Math.PI * 2) * 0.016);
  geometry.computeVertexNormals();
  return geometry;
}

interface Sheet {
  side: -1 | 1;
  along: number;
  z: number;
  seed: number;
  spin: number;
  /** Already loose when the page opens. */
  loose: number;
  lift: number;
}

function buildSheets(): { sheets: Sheet[]; width: number; length: number } {
  const random = seeded(12);
  const columns = 18;
  const rows = 3;
  const width = (HL * 2 + 0.9) / columns;
  const length = SLOPE / rows;
  const sheets: Sheet[] = [];
  const loose = new Map([['1|0|3', 0.5], ['1|0|4', 0.95], ['1|0|5', 0.62], ['1|1|4', 0.34], ['-1|0|4', 0.75], ['-1|0|6', 0.4], ['1|0|8', 0.22], ['1|1|11', 0.16], ['-1|0|9', 0.3]]);
  for (const side of [-1, 1] as const) {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < columns; c += 1) {
        const z = HL + 0.45 - (c + 0.5) * width;
        sheets.push({ side, along: (r + 0.5) * length, z, seed: random(), spin: random() - 0.5, loose: loose.get(`${side}|${r}|${c}`) ?? 0, lift: 0 });
      }
    }
  }
  return { sheets, width, length };
}

/** Straight members (posts, trusses, purlins) as one instanced cylinder. */
function members(list: Array<[THREE.Vector3, THREE.Vector3, number]>, material: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), material, list.length);
  const up = new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4();
  list.forEach(([a, b, r], i) => {
    const d = b.clone().sub(a);
    const length = d.length();
    m.compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, d.normalize()), new THREE.Vector3(r, length, r));
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Overlapping feathers, row on row, drawn into the plumage colour and its bumps. */
function feather(material: THREE.MeshStandardMaterial) {
  if (material.userData.feathered) return;
  material.userData.feathered = true;
  const pose = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    pose.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlume;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlume = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vPlume;
         // Height of the feather at a point: rows run from head to tail, each lapping the next.
         float plume( vec3 p ) {
           vec2 q = vec2( atan( p.x, p.y - 0.16 ) * 7.0, -p.z * 84.0 + p.y * 18.0 );
           float row = floor( q.y );
           vec2 cell = vec2( fract( q.x + mod( row, 2.0 ) * 0.5 ) - 0.5, fract( q.y ) );
           float tip = cell.y + cell.x * cell.x * 2.2;
           return smoothstep( 1.12, 0.35, tip ) * 0.7 + 0.3 * smoothstep( 0.06, 0.0, abs( cell.x ) );
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float lap = plume( vPlume );
         float barb = sin( vPlume.x * 900.0 + vPlume.z * 500.0 ) * 0.5 + 0.5;
         diffuseColor.rgb *= mix( 0.6, 1.14, lap ) * ( 0.92 + 0.12 * barb );
         // Darker towards the tail and under the belly, golden on the neck.
         diffuseColor.rgb *= mix( vec3( 0.46, 0.40, 0.40 ), vec3( 1.0 ), smoothstep( -0.17, -0.06, vPlume.z ) );
         diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.25, 1.02, 0.72 ), smoothstep( 0.22, 0.28, vPlume.y ) * smoothstep( 0.0, 0.08, vPlume.z ) );
         diffuseColor.rgb *= 0.62 + 0.38 * smoothstep( 0.08, 0.17, vPlume.y );`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         vec3 alongX = dFdx( -vViewPosition );
         vec3 alongY = dFdy( -vViewPosition );
         float rise = lap * 0.003;
         vec3 r1 = cross( alongY, normal );
         vec3 r2 = cross( normal, alongX );
         float det = dot( alongX, r1 );
         vec3 bump = sign( det ) * ( dFdx( rise ) * r1 + dFdy( rise ) * r2 );
         if ( abs( det ) > 1e-12 ) normal = normalize( abs( det ) * normal - bump );`
      );
  };
  material.customProgramCacheKey = () => `${key}|feathered`;
  material.needsUpdate = true;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Pointer3 {
  origin: THREE.Vector3;
  direction: THREE.Vector3;
  active: boolean;
}

export function DawnShed({ surface, pointer }: { surface: THREE.Texture; pointer: { current: Pointer3 } }) {
  const roofRef = useRef<THREE.InstancedMesh>(null);

  const built = useMemo(() => {
    const uniforms = { uSurface: { value: surface } };
    const tin = dawnMaterial('tin', { color: '#a3aba6', metalness: 0.82, roughness: 0.4, side: THREE.DoubleSide, envMapIntensity: 1.15 }, {
      uniforms,
      fragmentHead: TRIPLANAR,
      color: /* glsl */ `
        vec4 tinA = texture2D( uSurface, vDawnLocal.xz * vec2( 0.32, 0.21 ) + vDawnSeed * 7.0 );
        vec4 tinB = texture2D( uSurface, vDawnLocal.xz * 1.7 + vDawnSeed * 3.0 );
        float rust = smoothstep( 0.52, 0.72, tinA.a + ( tinB.b - 0.5 ) * 0.5 + smoothstep( 0.55, 0.9, abs( vDawnLocal.x ) ) * 0.16 );
        diffuseColor.rgb = mix( diffuseColor.rgb * ( 0.72 + 0.5 * tinB.b ), mix( vec3( 0.13, 0.045, 0.018 ), vec3( 0.34, 0.14, 0.05 ), tinB.b ), rust );`,
      roughness: 'roughnessFactor = mix( roughnessFactor * ( 0.7 + 0.6 * tinB.b ), 0.95, rust );',
      normal: 'normal = roughen( normal, vDawnLocal + vDawnSeed * 9.0, vec3( 0.0, 1.0, 0.0 ), 0.9, 0.35 );',
    });
    const laterite = dawnMaterial('laterite', { color: '#ffffff', roughness: 0.94 }, {
      uniforms,
      fragmentHead: TRIPLANAR,
      color: /* glsl */ `
        vec3 blockN = inverseTransformDirection( normalize( vNormal ), viewMatrix );
        vec4 pore = surfaceAt( vDawnWorld + vDawnSeed * 5.0, blockN, 1.15 );
        diffuseColor.rgb = mix( vec3( 0.16, 0.052, 0.026 ), vec3( 0.52, 0.22, 0.10 ), pore.b ) * ( 0.75 + 0.5 * vDawnSeed );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.33, 0.24 ), smoothstep( 0.6, 0.8, pore.a ) * 0.3 );`,
      normal: 'normal = roughen( normal, vDawnWorld + vDawnSeed * 5.0, blockN, 1.15, 2.6 );',
    });
    const timber = dawnMaterial('timber', { color: '#6f5a45', roughness: 0.85 }, {
      uniforms,
      fragmentHead: TRIPLANAR,
      color: 'diffuseColor.rgb *= 0.5 + texture2D( uSurface, vec2( vDawnWorld.y * 0.35 + vDawnWorld.x * 0.2, ( vDawnWorld.z + vDawnWorld.x ) * 1.4 ) ).b;',
    });
    const cloth = dawnMaterial('cloth', { color: '#e2a92c', roughness: 0.78, side: THREE.DoubleSide }, {
      uniforms,
      fragmentHead: TRIPLANAR,
      vertex: /* glsl */ `
        float hang = 1.0 - uv.y;
        float wave = sin( position.x * 2.4 + uTime * 1.5 ) + 0.55 * sin( position.x * 5.3 - uTime * 2.2 + position.y * 2.0 );
        dawnAt.x += sign( dawnAt.x ) * ( hang * ( 0.05 + 0.055 * wave ) + 0.02 );`,
      color: /* glsl */ `
        vec4 weave = texture2D( uSurface, vDawnLocal.xy * vec2( 0.45, 0.9 ) );
        diffuseColor.rgb *= 0.66 + 0.6 * weave.b;
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.22, 0.10, 0.045 ), smoothstep( 0.15, -0.55, vDawnLocal.y ) * 0.45 * weave.a * 2.0 );`,
      normal: 'normal = roughen( normal, vec3( vDawnLocal.x, 0.0, vDawnLocal.y ), vec3( 0.0, 1.0, 0.0 ), 0.35, 1.2 );',
      // Lit through from inside.
      glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.70, 0.34 ) * 0.42;',
    });
    const concrete = dawnMaterial('plinth', { color: '#8d8377', roughness: 0.95 }, {
      uniforms,
      fragmentHead: TRIPLANAR,
      color: 'diffuseColor.rgb *= 0.6 + 0.65 * surfaceAt( vDawnWorld, vec3( 0.0, 1.0, 0.0 ), 0.4 ).b;',
      normal: 'normal = roughen( normal, vDawnWorld, vec3( 0.0, 1.0, 0.0 ), 0.5, 0.8 );',
    });
    const litter = dawnMaterial('litter', { color: '#ffffff', roughness: 1 }, {
      uniforms,
      fragmentHead: TRIPLANAR,
      color: /* glsl */ `
        vec4 husk = texture2D( uSurface, vDawnWorld.xz * 1.9 );
        vec4 trod = texture2D( uSurface, vDawnWorld.xz * 0.16 );
        diffuseColor.rgb = mix( vec3( 0.26, 0.16, 0.07 ), vec3( 0.72, 0.52, 0.27 ), husk.b ) * ( 0.65 + 0.6 * trod.a );`,
      normal: 'normal = roughen( normal, vDawnWorld, vec3( 0.0, 1.0, 0.0 ), 1.9, 2.4 );',
    });
    const seam = new THREE.MeshBasicMaterial({ color: SEAM.clone(), fog: false });
    const bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.6, 2.5), fog: false });
    const fitting = dawnMaterial('fitting', { vertexColors: true, roughness: 0.45 });
    const wire = createMeshMaterial('high');

    // Walls: courses of laterite blocks round the shed, open at the front door.
    const block = new RoundedBoxGeometry(1, 1, 1, 3, 0.055);
    const random = seeded(4);
    const blocks: THREE.Matrix4[] = [];
    const courses = 4;
    const h = WALL / courses;
    const course = (from: THREE.Vector3, to: THREE.Vector3, row: number) => {
      const run = to.clone().sub(from);
      const total = run.length();
      const count = Math.round(total / 0.46);
      const size = total / count;
      const yaw = Math.atan2(-run.z, run.x);
      const half = row % 2;
      for (let i = 0; i < count + half; i += 1) {
        const s0 = Math.max(0, (i - half / 2) * size);
        const s1 = Math.min(total, (i + 1 - half / 2) * size);
        const at = from.clone().addScaledVector(run, (s0 + s1) / 2 / total);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((random() - 0.5) * 0.02, yaw + (random() - 0.5) * 0.035, (random() - 0.5) * 0.02));
        blocks.push(new THREE.Matrix4().compose(v(at.x, PLINTH + (row + 0.5) * h, at.z), q, v(s1 - s0 - 0.03, h - 0.027, 0.22 + random() * 0.035)));
      }
    };
    for (let row = 0; row < courses; row += 1) {
      course(v(-HW, 0, -HL), v(-HW, 0, HL), row);
      course(v(HW, 0, HL), v(HW, 0, -HL), row);
      course(v(-HW, 0, HL), v(-DOOR, 0, HL), row);
      course(v(DOOR, 0, HL), v(HW, 0, HL), row);
      course(v(HW, 0, -HL), v(DOOR, 0, -HL), row);
      course(v(-DOOR, 0, -HL), v(-HW, 0, -HL), row);
    }
    const wall = new THREE.InstancedMesh(block, laterite, blocks.length);
    blocks.forEach((m, i) => wall.setMatrixAt(i, m));
    wall.castShadow = wall.receiveShadow = true;

    // The light in the joints: a thin bright core inside each wall.
    const cores: Array<[number, number, number, number]> = [
      [-HW, 0, 0.12, HL * 2 - 0.1],
      [HW, 0, 0.12, HL * 2 - 0.1],
      ...[-1, 1].flatMap((s) => [-HL, HL].map((z): [number, number, number, number] => [s * (HW + DOOR) / 2, z, HW - DOOR - 0.1, 0.12])),
    ];

    // Frame.
    const frame: Array<[THREE.Vector3, THREE.Vector3, number]> = [];
    const bays = 6;
    for (let i = 0; i <= bays; i += 1) {
      const z = -HL + (i / bays) * HL * 2;
      for (const s of [-1, 1]) {
        frame.push([v(s * HW, PLINTH, z), v(s * HW, EAVES, z), 0.062]);
        frame.push([v(s * (HW + OVERHANG * 0.8), EAVES - RISE * OVERHANG * 0.8 - 0.03, z), v(0, RIDGE - 0.05, z), 0.05]);
        frame.push([v(s * HW * 0.5, EAVES, z), v(s * HW * 0.5, EAVES + (RIDGE - EAVES) / 2, z), 0.03]);
        frame.push([v(0, EAVES, z), v(s * HW * 0.5, EAVES + (RIDGE - EAVES) / 2, z), 0.03]);
      }
      frame.push([v(-HW, EAVES, z), v(HW, EAVES, z), 0.045]);
      frame.push([v(0, EAVES, z), v(0, RIDGE - 0.05, z), 0.035]);
    }
    for (const s of [-1, 1]) {
      frame.push([v(s * HW, EAVES, -HL), v(s * HW, EAVES, HL), 0.05]);
      frame.push([v(s * HW, PLINTH + WALL + 0.02, -HL), v(s * HW, PLINTH + WALL + 0.02, HL), 0.035]);
      for (let k = 0; k < 5; k += 1) {
        const x = s * (0.25 + (k / 4) * (HW + 0.4));
        const y = RIDGE - Math.abs(x) * RISE - 0.03;
        frame.push([v(x, y, -HL - 0.4), v(x, y, HL + 0.4), 0.028]);
      }
      for (const z of [-HL, HL]) frame.push([v(s * DOOR, PLINTH, z), v(s * DOOR, EAVES, z), 0.05]);
    }

    const { sheets, width, length } = buildSheets();
    const sheet = sheetGeometry(width + 0.06, length + 0.12);
    const roof = new THREE.InstancedMesh(sheet, tin, sheets.length);
    roof.castShadow = roof.receiveShadow = true;
    roof.frustumCulled = false;
    roof.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const layout = buildShedLayout({ length: HL * 2, width: HW * 2, eavesHeight: EAVES, ridgeHeight: RIDGE, roofType: 'gable' });
    const interior = buildInteriorLayout({ length: HL * 2, width: HW * 2, birdType: 'layer-floor', feedingSystem: 'manual', cageTiers: 2, birds: 260, quality: 'high' });
    const stand = (list: Array<[number, number]>, geometry: THREE.BufferGeometry) => {
      const mesh = new THREE.InstancedMesh(geometry, fitting, Math.max(1, list.length));
      mesh.count = list.length;
      list.forEach(([x, z], i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, LITTER_TOP + 0.03, z)));
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    };
    const feeders = stand(interior.feeders, tubeFeederGeometry());
    const drinkers = stand(interior.drinkers, bellDrinkerGeometry());
    const cords = members(BULBS.map((z) => [v(0, RIDGE - 0.1, z), v(0, 2.5, z), 0.008]), timber);
    const skeleton = members(frame, timber);
    const curtain = new THREE.PlaneGeometry(1, 1, 60, 10);
    const netting = metrePlane(HL * 2, EAVES - PLINTH - WALL);
    return {
      materials: { concrete, litter, seam, bulb, cloth, wire },
      objects: [wall, skeleton, cords, feeders, drinkers],
      cores, roof, sheets, length, layout, interior, curtain, netting,
      disposables: [tin, laterite, timber, cloth, concrete, litter, seam, bulb, fitting, wire, block, sheet, curtain, netting, skeleton.geometry, cords.geometry],
    };
  }, [surface]);
  useDisposal(built.disposables);

  // The hens are the planner's own (BirdFlock); close to the camera they also need feathers.
  const flockRef = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const bodies = flockRef.current?.getObjectByName('birds-bodies') as THREE.InstancedMesh | undefined;
    if (bodies) feather(bodies.material as THREE.MeshStandardMaterial);
  }, [built]);

  const scratch = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), n: new THREE.Vector3(), hit: new THREE.Vector3() }), []);

  useFrame(({ clock }, delta) => {
    const time = clock.elapsedTime;
    const open = dawn.uOpen.value;
    const { m, q, e, p, s, n, hit } = scratch;
    // From inside, the joints would outshine the flock.
    built.materials.seam.color.copy(SEAM).multiplyScalar(1 - 0.72 * dawn.uInside.value);
    // Where the pointer meets the roof, roughly: the plane half way up it.
    const ray = pointer.current;
    let touching = false;
    if (ray.active && open < 0.3 && ray.direction.y < -0.01) {
      const t = ((EAVES + RIDGE) / 2 - ray.origin.y) / ray.direction.y;
      hit.copy(ray.origin).addScaledVector(ray.direction, t);
      touching = true;
    }
    built.sheets.forEach((sheet, i) => {
      const down = sheet.along * Math.cos(PITCH);
      const x = sheet.side * down;
      const y = RIDGE - down * RISE;
      let near = 0;
      if (touching) near = Math.max(0, 1 - Math.hypot(hit.x - x, hit.z - sheet.z) / 2.3) ** 1.5 * 0.55;
      // The front sheets go first, then a wave down the shed.
      const order = (HL - sheet.z) / (HL * 2);
      const opened = smooth(order * 0.5 + sheet.seed * 0.16, order * 0.5 + 0.5, open);
      const target = Math.max(near, sheet.loose);
      sheet.lift += (target - sheet.lift) * Math.min(1, delta * 4.5);
      const bob = Math.sin(time * (0.55 + sheet.seed * 0.5) + sheet.seed * 20) * 0.05 * Math.min(1, sheet.lift * 3 + opened);
      const up = sheet.lift * 0.95 + opened * (4.2 + sheet.seed * 5.5) + bob;
      const out = sheet.lift * 0.22 + opened * (3.6 + sheet.seed * 4.5);
      n.set(sheet.side * Math.sin(PITCH), Math.cos(PITCH), 0);
      p.set(x, y + 0.03, sheet.z).addScaledVector(n, up);
      p.x += sheet.side * out;
      const tumble = sheet.lift * 0.5 + opened * 2.4;
      e.set(sheet.spin * tumble * 1.3 + Math.sin(time * 0.4 + sheet.seed * 9) * 0.05 * tumble, sheet.spin * tumble, -sheet.side * PITCH + sheet.spin * tumble * 0.8);
      q.setFromEuler(e);
      m.compose(p, q, s);
      built.roof.setMatrixAt(i, m);
    });
    built.roof.instanceMatrix.needsUpdate = true;
  });

  const { materials } = built;
  const opening = EAVES - PLINTH - WALL;
  return (
    <group name="dawn-shed">
      <mesh material={materials.concrete} position={[0, PLINTH / 2 - 0.2, 0]} receiveShadow castShadow>
        <boxGeometry args={[HW * 2 + 0.9, PLINTH + 0.4, HL * 2 + 0.9]} />
      </mesh>
      <mesh material={materials.litter} rotation-x={-Math.PI / 2} position={[0, LITTER_TOP, 0]} receiveShadow>
        <planeGeometry args={[HW * 2 - 0.2, HL * 2 - 0.2]} />
      </mesh>
      {built.objects.map((object) => <primitive key={object.uuid} object={object} />)}
      <primitive ref={roofRef} object={built.roof} />
      {built.cores.map(([x, z, w, d]) => (
        <mesh key={`${x}|${z}`} material={materials.seam} position={[x, PLINTH + WALL / 2 - 0.01, z]}>
          <boxGeometry args={[w, WALL - 0.05, d]} />
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh geometry={built.netting} material={materials.wire} rotation-y={Math.PI / 2} position={[side * (HW - 0.05), PLINTH + WALL + opening / 2, 0]}>
          </mesh>
          {/* Curtains, let down part way, one to each pair of bays. */}
          {[-1, 0, 1].map((k) => (
            <mesh key={k} geometry={built.curtain} material={materials.cloth} rotation-y={Math.PI / 2} scale={[HL * 0.655, 0.78 + (k + 1) * 0.11 * (side > 0 ? 1 : 0.6), 1]} position={[side * (HW + 0.09), EAVES - 0.02 - (0.78 + (k + 1) * 0.11 * (side > 0 ? 1 : 0.6)) / 2, k * HL * 0.665]} castShadow receiveShadow />
          ))}
        </group>
      ))}
      {BULBS.map((z) => (
        <mesh key={z} material={materials.bulb} position={[0, 2.45, z]}>
          <sphereGeometry args={[0.055, 16, 12]} />
        </mesh>
      ))}
      <pointLight color="#ffb35c" intensity={17} distance={15} decay={1.7} position={[0, 2.3, 3.2]} />
      <pointLight color="#ffab50" intensity={17} distance={15} decay={1.7} position={[0, 2.3, -3.2]} />
      <pointLight color="#ff9b3d" intensity={16} distance={10} decay={1.8} position={[0, 1.4, HL + 1.1]} />
      <group ref={flockRef}>
        <BirdFlock layout={built.layout} interior={built.interior} quality="high" />
      </group>
    </group>
  );
}
