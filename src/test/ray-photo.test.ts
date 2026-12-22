import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { copyScene } from '@/components/farm/scene/rayPhoto';
import { RayKind } from '@/components/farm/scene/rayShader';

const camera = new THREE.PerspectiveCamera();
const triangle = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3));

describe('copyScene', () => {
  it('writes every instance out as its own triangles, placed and tinted', () => {
    const scene = new THREE.Scene();
    const mesh = new THREE.InstancedMesh(triangle(), new THREE.MeshStandardMaterial({ color: '#ffffff' }), 2);
    mesh.setMatrixAt(0, new THREE.Matrix4());
    mesh.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, 0, 0));
    mesh.setColorAt(0, new THREE.Color(1, 0, 0));
    mesh.setColorAt(1, new THREE.Color(0, 1, 0));
    mesh.position.y = 2;
    scene.add(mesh);
    scene.updateMatrixWorld(true);
    const copy = copyScene(scene, camera, 'broiler');
    expect(copy.at).toBe(6);
    expect([...copy.positions.slice(9, 12)]).toEqual([5, 2, 0]);
    expect([...copy.colors.slice(12, 15)]).toEqual([0, 1, 0]);
  });

  it('knows the soil, and leaves out hidden parts, editing aids and unlit helpers', () => {
    const scene = new THREE.Scene();
    const add = (name: string, material: THREE.Material, visible = true) => {
      const mesh = new THREE.Mesh(triangle(), material);
      Object.assign(mesh, { name, visible });
      scene.add(mesh);
    };
    add('environment-ground', new THREE.MeshStandardMaterial({ roughness: 1 }));
    add('hidden', new THREE.MeshStandardMaterial(), false);
    add('selection-outline', new THREE.MeshStandardMaterial());
    add('guide', new THREE.MeshBasicMaterial());
    const copy = copyScene(scene, camera, 'broiler');
    expect(copy.at).toBe(3);
    expect(Math.floor(copy.colors[3])).toBe(RayKind.soil);
  });

  it('lets light through see-through sheets', () => {
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(triangle(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 })));
    expect(copyScene(scene, camera, 'broiler').normals[3]).toBeCloseTo(0.3);
  });
});
