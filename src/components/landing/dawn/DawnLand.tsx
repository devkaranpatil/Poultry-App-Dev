import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { treeShapes } from '@/components/farm/scene/environmentGeometry';
import { useDisposal } from '@/components/farm/scene/structureHelpers';
import { SHED, TRIPLANAR, dawnMaterial, fbm, groundAt, noise2, seeded } from './dawnShared';

/** The land and sky round the shed: laterite ground, hills in haze, rocks, dry grass, palms, and a sky with the sun in it. */

function terrain(): THREE.BufferGeometry {
  // A square grid bent so that most of its triangles lie near the camera.
  const cells = 300;
  const reach = 260;
  const geometry = new THREE.PlaneGeometry(2, 2, cells, cells);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i += 1) {
    const u = position.getX(i);
    const v = position.getY(i);
    const x = reach * Math.sign(u) * (0.12 * Math.abs(u) + 0.88 * Math.abs(u) ** 2.6);
    const z = -reach * Math.sign(v) * (0.12 * Math.abs(v) + 0.88 * Math.abs(v) ** 2.6);
    position.setXYZ(i, x, groundAt(x, z), z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function rock(): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, 4);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const geometry = mergeVertices(base);
  base.dispose();
  const p = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 0.72 + 0.55 * fbm(x * 1.4 + 5 + y, z * 1.4 + 5 - y, 4);
    p.setXYZ(i, x * k * 1.15, y * k * 0.68, z * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** One tuft: seven curved blades. */
function tuft(): THREE.BufferGeometry {
  const random = seeded(5);
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  for (let b = 0; b < 7; b += 1) {
    const yaw = random() * Math.PI * 2;
    const lean = 0.12 + random() * 0.3;
    const h = 0.6 + random() * 0.4;
    const ox = (random() - 0.5) * 0.24;
    const oz = (random() - 0.5) * 0.24;
    const start = positions.length / 3;
    for (let s = 0; s <= 4; s += 1) {
      const t = s / 4;
      const w = 0.021 * (1 - t * t);
      const out = lean * t * t;
      for (const side of [-1, 1]) {
        positions.push(ox + Math.cos(yaw) * out - Math.sin(yaw) * w * side, h * t * (1 - out * 0.35), oz + Math.sin(yaw) * out + Math.cos(yaw) * w * side);
        normals.push(Math.cos(yaw) * 0.4, 1, Math.sin(yaw) * 0.4);
      }
      if (s > 0) {
        const k = start + s * 2;
        index.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  return geometry;
}

function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, places: THREE.Matrix4[], shadow: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  places.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.frustumCulled = false;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}

const place = (x: number, y: number, z: number, yaw: number, sx: number, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(sx, sy, sz));

export function DawnLand({ surface }: { surface: THREE.Texture }) {
  const built = useMemo(() => {
    const uniforms = { uSurface: { value: surface } };
    const ground = dawnMaterial('ground', { color: '#ffffff', roughness: 0.96, metalness: 0 }, {
      uniforms,
      fragmentHead: TRIPLANAR,
      color: /* glsl */ `
        vec3 gn = normalize( cross( dFdx( vDawnWorld ), dFdy( vDawnWorld ) ) );
        vec4 broad = texture2D( uSurface, vDawnWorld.xz * 0.021 );
        vec4 fine = texture2D( uSurface, vDawnWorld.xz * 0.31 );
        vec3 soil = mix( vec3( 0.20, 0.078, 0.036 ), vec3( 0.40, 0.17, 0.075 ), fine.b );
        vec3 straw = mix( vec3( 0.20, 0.15, 0.055 ), vec3( 0.36, 0.27, 0.10 ), fine.b );
        vec3 green = mix( vec3( 0.028, 0.062, 0.030 ), vec3( 0.075, 0.125, 0.045 ), fine.b );
        float shedAway = length( max( abs( vDawnWorld.xz ) - vec2( 3.8, 6.6 ), 0.0 ) );
        float growth = smoothstep( 0.44, 0.60, broad.a + ( fine.b - 0.5 ) * 0.35 ) * smoothstep( 2.0, 7.0, shedAway );
        vec3 cover = mix( straw, green, smoothstep( 0.45, 0.62, texture2D( uSurface, vDawnWorld.zx * 0.013 ).a + smoothstep( 40.0, 120.0, shedAway ) * 0.25 ) );
        diffuseColor.rgb = mix( soil, cover, growth * smoothstep( 0.45, 0.8, abs( gn.y ) ) );
        // Damp and trodden close to the wall.
        diffuseColor.rgb *= 0.62 + 0.38 * smoothstep( 0.0, 1.6, shedAway );`,
      normal: /* glsl */ `
        normal = roughen( normal, vDawnWorld, vec3( 0.0, 1.0, 0.0 ), 0.31, 1.5 * exp( -length( vViewPosition ) * 0.018 ) );
        normal = roughen( normal, vDawnWorld, vec3( 0.0, 1.0, 0.0 ), 0.045, 1.1 );`,
    });
    const stone = dawnMaterial('stone', { color: '#6d4a3a', roughness: 0.92 }, {
      uniforms,
      fragmentHead: TRIPLANAR,
      color: 'diffuseColor.rgb *= 0.55 + 0.9 * surfaceAt( vDawnWorld, vec3( 0.0, 1.0, 0.0 ), 0.6 ).b * ( 0.8 + 0.4 * vDawnSeed );',
      normal: 'normal = roughen( normal, vDawnWorld, inverseTransformDirection( normal, viewMatrix ), 0.55, 1.8 );',
    });
    const grass = dawnMaterial('grass', { color: '#ffffff', roughness: 0.85, side: THREE.DoubleSide }, {
      vertex: /* glsl */ `
        float bend = position.y * position.y;
        float gust = sin( uTime * 1.3 + dawnAt.x * 0.35 + dawnAt.z * 0.22 ) + 0.5 * sin( uTime * 3.1 + dawnAt.x * 1.7 );
        dawnAt.x += bend * gust * 0.07; dawnAt.z += bend * gust * 0.04;`,
      color: 'diffuseColor.rgb = mix( mix( vec3( 0.05, 0.075, 0.022 ), vec3( 0.12, 0.085, 0.03 ), vDawnSeed ), mix( vec3( 0.34, 0.33, 0.12 ), vec3( 0.62, 0.45, 0.17 ), vDawnSeed ), vDawnLocal.y );',
      // Backlit blades pass the low sun through.
      glow: 'totalEmissiveRadiance += diffuseColor.rgb * vDawnLocal.y * 1.5 * pow( max( dot( normalize( vDawnWorld - cameraPosition ), uSun ), 0.0 ), 3.0 );',
    });
    const leaf = dawnMaterial('leaf', { color: '#2c4326', roughness: 0.8, vertexColors: true, side: THREE.DoubleSide }, {
      vertex: 'dawnAt.x += sin( uTime * 0.9 + dawnAt.z ) * 0.02 * max( position.y - 0.5, 0.0 ) * 8.0;',
      glow: 'totalEmissiveRadiance += diffuseColor.rgb * 1.2 * pow( max( dot( normalize( vDawnWorld - cameraPosition ), uSun ), 0.0 ), 4.0 );',
    });
    const wood = dawnMaterial('bark', { color: '#6b5b4c', roughness: 0.95, vertexColors: true });

    const random = seeded(21);
    const rocks: THREE.Matrix4[] = [];
    while (rocks.length < 170) {
      const a = random() * Math.PI * 2;
      const r = 8.5 + random() ** 1.6 * 46;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(x) < SHED.halfWidth + 1.6 && Math.abs(z) < SHED.halfLength + 5) continue;
      const s = 0.08 + random() ** 4 * 1.1;
      rocks.push(place(x, groundAt(x, z) - s * 0.18, z, random() * 6.3, s * (0.8 + random() * 0.5), s, s));
    }
    const tufts: THREE.Matrix4[] = [];
    for (let tries = 0; tufts.length < 9000 && tries < 60000; tries += 1) {
      const a = random() * Math.PI * 2;
      const r = 5 + random() ** 0.8 * 40;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(x) < SHED.halfWidth + 0.9 && Math.abs(z) < SHED.halfLength + 1.2) continue;
      if (Math.abs(x) < 1.5 && z > 0) continue; // the path to the door
      if (noise2(x * 0.24 + 40, z * 0.24 + 12) < 0.34 + random() * 0.2) continue;
      const s = 0.22 + random() * 0.42;
      tufts.push(place(x, groundAt(x, z) - 0.03, z, random() * 6.3, s, s * (0.8 + random() * 0.6), s));
    }
    const trees = (count: number, near: number, far: number, tall: number, seed: number, slim = 1) => {
      const r2 = seeded(seed);
      const list: THREE.Matrix4[] = [];
      while (list.length < count) {
        // Behind and beside the shed, never between it and the opening camera.
        const a = Math.PI * (0.72 + r2() * 1.22);
        const r = near + r2() * (far - near);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const h = tall * (0.75 + r2() * 0.5);
        list.push(place(x, groundAt(x, z) - 0.1, z, r2() * 6.3, h * slim, h, h * slim));
      }
      return list;
    };
    const palm = treeShapes('palm');
    const neem = treeShapes('broadleaf');
    const palms = trees(26, 25, 84, 10.5, 3, 0.72);
    const neems = trees(34, 38, 115, 7, 8, 1.25);
    const shapes = { ground: terrain(), rock: rock(), tuft: tuft() };
    const land = new THREE.Mesh(shapes.ground, ground);
    land.receiveShadow = true;
    const objects: THREE.Object3D[] = [land, scatter(shapes.rock, stone, rocks, true), scatter(shapes.tuft, grass, tufts, false)];
    for (const [shape, places] of [[palm, palms], [neem, neems]] as const) {
      objects.push(scatter(shape.leaves, leaf, places, true));
      if (shape.wood) objects.push(scatter(shape.wood, wood, places, true));
    }
    const disposables: Array<THREE.BufferGeometry | THREE.Material> = [ground, stone, grass, leaf, wood, ...Object.values(shapes), palm.leaves, neem.leaves];
    if (palm.wood) disposables.push(palm.wood);
    if (neem.wood) disposables.push(neem.wood);
    return { objects, disposables };
  }, [surface]);
  useDisposal(built.disposables);
  return <group name="dawn-land">{built.objects.map((object) => <primitive key={object.uuid} object={object} />)}</group>;
}
