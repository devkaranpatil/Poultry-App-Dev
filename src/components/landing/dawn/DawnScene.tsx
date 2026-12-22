import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { DawnAir } from './DawnAir';
import { DawnLand } from './DawnLand';
import { skyMaterial } from './dawnSky';
import { DawnShed, type Pointer3 } from './DawnShed';
import { createLens } from './dawnLens';
import { SUN, dawn, surfaceTexture } from './dawnShared';

/** The camera's path: outside at dawn, up over the opening roof, down among the flock, and on towards the sun. */
const SHOTS: Array<{ at: number; from: [number, number, number]; to: [number, number, number]; fov: number }> = [
  { at: 0, from: [15.4, 2.3, 18.2], to: [-5.0, 4.1, -1.2], fov: 34 },
  { at: 0.16, from: [13.8, 3.7, 16.0], to: [-3.6, 3.4, -1], fov: 35 },
  { at: 0.36, from: [8.8, 8.2, 11.4], to: [-1.0, 1.4, 0.4], fov: 38 },
  { at: 0.52, from: [2.4, 7.2, 8.4], to: [-0.2, 0.8, -0.6], fov: 44 },
  { at: 0.66, from: [0.4, 1.7, 5.7], to: [-0.3, 0.75, -1.5], fov: 50 },
  { at: 0.82, from: [0.55, 0.62, 2.6], to: [-0.5, 0.75, -4], fov: 52 },
  { at: 1, from: [0.1, 0.78, -1.2], to: [-1.3, 1.45, -12], fov: 50 },
];

const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const path = (pick: 'from' | 'to') => new THREE.CatmullRomCurve3(SHOTS.map((shot) => new THREE.Vector3(...shot[pick])), false, 'centripetal');

interface RigProps {
  /** 0 at the top of the section, 1 at its end. Read every frame, so scrolling never re-renders React. */
  progress: { current: number };
  onReady: () => void;
  onTooSlow: () => void;
}

function DawnRig({ progress, onReady, onTooSlow }: RigProps) {
  const { gl, scene, size } = useThree();
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const surface = useMemo(() => surfaceTexture(), []);
  const sky = useMemo(() => skyMaterial(surface), [surface]);
  const curves = useMemo(() => ({ from: path('from'), to: path('to') }), []);
  const lens = useMemo(() => createLens(gl, scene, camera), [gl, scene, camera]);
  const light = useRef<THREE.DirectionalLight>(null);
  const pointer = useRef<Pointer3>({ origin: new THREE.Vector3(), direction: new THREE.Vector3(), active: false });
  const mouse = useRef({ x: 0, y: 0, tx: 0, ty: 0, inside: false });
  const state = useRef({ p: progress.current, speed: 0, frames: 0, slow: 0, sum: 0, ratio: Math.min(window.devicePixelRatio, 1.5) });
  const work = useMemo(() => ({ from: new THREE.Vector3(), to: new THREE.Vector3(), sun: new THREE.Vector3(), forward: new THREE.Vector3(), caster: new THREE.Raycaster(), ndc: new THREE.Vector2() }), []);

  // Reflections for the tin roof come from the same sky.
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const world = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), sky);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(49, 32).rotateX(-Math.PI / 2).translate(0, -1, 0), new THREE.MeshBasicMaterial({ color: '#3a2116' }));
    world.add(dome, floor);
    const target = pmrem.fromScene(world, 0.02);
    scene.environment = target.texture;
    scene.fog = new THREE.FogExp2('#4f6259', 0.0115);
    return () => {
      scene.environment = null;
      target.dispose();
      pmrem.dispose();
      dome.geometry.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
    };
  }, [gl, scene, sky]);
  useEffect(() => () => {
    surface.dispose();
    sky.dispose();
  }, [surface, sky]);
  useEffect(() => () => lens.dispose(), [lens]);
  useEffect(() => lens.resize(size.width, size.height, state.current.ratio), [lens, size]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const box = gl.domElement.getBoundingClientRect();
      mouse.current.tx = ((event.clientX - box.left) / box.width) * 2 - 1;
      mouse.current.ty = -(((event.clientY - box.top) / box.height) * 2 - 1);
      mouse.current.inside = event.clientY < box.bottom;
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [gl]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const s = state.current;
    const m = mouse.current;
    const before = s.p;
    s.p += (progress.current - s.p) * (1 - Math.exp(-delta * 5.5));
    s.speed += ((s.p - before) / Math.max(delta, 0.001) - s.speed) * Math.min(1, delta * 8);
    m.x += (m.tx - m.x) * Math.min(1, delta * 3);
    m.y += (m.ty - m.y) * Math.min(1, delta * 3);

    const last = SHOTS.length - 1;
    let k = 0;
    while (k < last - 1 && s.p > SHOTS[k + 1].at) k += 1;
    const within = THREE.MathUtils.clamp((s.p - SHOTS[k].at) / (SHOTS[k + 1].at - SHOTS[k].at), 0, 1);
    const u = (k + within) / last;
    curves.from.getPoint(u, work.from);
    curves.to.getPoint(u, work.to);
    const sway = 1 - ease(0.45, 0.65, s.p) * 0.82;
    const time = clock.elapsedTime;
    camera.position.copy(work.from);
    camera.position.x += (m.x * 0.7 + Math.sin(time * 0.21) * 0.16) * sway;
    camera.position.y += (m.y * 0.35 + Math.sin(time * 0.33) * 0.07) * sway;
    camera.position.z -= m.x * 0.5 * sway;
    camera.lookAt(work.to);
    // Narrow windows see the same width of shed.
    const wide = Math.max(1, 1.62 / camera.aspect);
    camera.fov = THREE.MathUtils.lerp(SHOTS[k].fov, SHOTS[k + 1].fov, within) * (1 + (wide - 1) * 0.75);
    // The shed stands right of centre, leaving the left for the words.
    const aside = camera.aspect > 1.2 ? 0.115 - 0.045 * ease(0.2, 0.5, s.p) : 0;
    camera.setViewOffset(size.width, size.height, -aside * size.width, camera.aspect > 1.2 ? 0 : size.height * 0.16, size.width, size.height);
    camera.updateMatrixWorld();

    dawn.uTime.value = time;
    dawn.uOpen.value = ease(0.12, 0.5, s.p);
    dawn.uInside.value = ease(0.5, 0.68, s.p);
    work.ndc.set(m.x, m.y);
    work.caster.setFromCamera(work.ndc, camera);
    pointer.current.origin.copy(work.caster.ray.origin);
    pointer.current.direction.copy(work.caster.ray.direction);
    pointer.current.active = m.inside;

    const { uniforms } = lens;
    uniforms.uTime.value = time;
    uniforms.uWarp.value = Math.min(1, ease(0.44, 0.56, s.p) * (1 - ease(0.57, 0.68, s.p)) * 0.85 + Math.min(0.35, Math.abs(s.speed) * 0.5));
    work.sun.copy(SUN).multiplyScalar(400).add(camera.position);
    camera.getWorldDirection(work.forward);
    const facing = work.forward.dot(SUN);
    work.sun.project(camera);
    uniforms.uSunAt.value.set(work.sun.x * 0.5 + 0.5, work.sun.y * 0.5 + 0.5, ease(0.25, 0.7, facing) * (1 - 0.35 * ease(0.6, 0.8, s.p)));
    lens.bloom.strength = 0.4 - 0.12 * dawn.uInside.value;
    gl.toneMappingExposure = 0.98 - 0.1 * dawn.uInside.value;

    lens.render(delta);

    // The first frames compile shaders; judge the speed after them.
    s.frames += 1;
    if (s.frames === 3) onReady();
    if (s.frames > 20 && rawDelta < 0.5) {
      s.sum += rawDelta;
      if ((s.frames - 20) % 45 === 0) {
        const average = s.sum / 45;
        s.sum = 0;
        if (average > 0.024 && s.ratio > 0.75) {
          s.ratio = Math.max(0.7, s.ratio * 0.8);
          lens.resize(size.width, size.height, s.ratio);
        } else if (average > 0.05) {
          s.slow += 1;
          if (s.slow >= 3) onTooSlow();
        }
      }
    }
  }, 1);

  return (
    <>
      <mesh material={sky} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[400, 48, 32]} />
      </mesh>
      <directionalLight
        ref={light}
        color="#ffc27a"
        intensity={4.2}
        position={SUN.clone().multiplyScalar(60)}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={18}
        shadow-camera-bottom={-14}
        shadow-camera-near={10}
        shadow-camera-far={120}
      />
      <hemisphereLight color="#7d9a93" groundColor="#40261a" intensity={0.62} />
      <DawnLand surface={surface} />
      <DawnShed surface={surface} pointer={pointer} />
      <DawnAir surface={surface} />
    </>
  );
}

export default function DawnScene({ running, ...rig }: RigProps & { running: boolean }) {
  return (
    <Canvas
      aria-hidden="true"
      frameloop={running ? 'always' : 'never'}
      dpr={1}
      shadows="soft"
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ position: SHOTS[0].from, fov: SHOTS[0].fov, near: 0.08, far: 900 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
      }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <DawnRig {...rig} />
    </Canvas>
  );
}
