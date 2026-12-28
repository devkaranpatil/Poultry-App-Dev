import { useCallback, useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { FarmConfig } from '@/types/farm';
import type { EditablePart } from '@/lib/sceneEdit';
import {
  axisView,
  easeFrom,
  fitOverviewToAspect,
  frameView,
  houseBox,
  interpolateView,
  moveSpeed,
  oppositeView,
  orbitView,
  presetView,
  startSlope,
  transitionDuration,
  zoomView,
  type CameraPreset,
  type Vec3,
  type View,
} from '@/lib/viewMath';
import { ORBIT_STEP } from '@/lib/viewportKeys';
import { partBounds } from './scene/partBounds';
import { angleOf, HIDDEN, inSight, sameGround, since, type FittedView } from './scene/heldView';
import { fitBoxView, insetsAt } from './scene/landView';
import type { LookRequest } from './scene/useLandViews';

export type { CameraPreset } from '@/lib/viewMath';

/** Something the view was asked to do with the camera. Each request carries a fresh id. */
export type CameraRequest = { id: number } & (
  | { kind: 'preset'; preset: CameraPreset }
  | { kind: 'frame'; part: EditablePart | null }
  | { kind: 'axis'; direction: Vec3 }
  | { kind: 'orbit'; azimuth: number; polar: number }
  | { kind: 'opposite' }
  | { kind: 'zoom'; factor: number }
  | ({ kind: 'look' } & LookRequest)
);

interface CameraControllerProps {
  config: FarmConfig;
  orbitControlsRef: React.RefObject<OrbitControlsImpl | null>;
  request: CameraRequest | null;
  reducedMotion: boolean;
  /** Controls distance limits, so a framed part is never pushed back out by the orbit. */
  limits: { minDistance: number; maxDistance: number };
  /** On a farm with land: how far the plot and what stands round it reach, so none of it is cut off. */
  landExtent?: number;
}

/**
 * The camera moves after the orbit controls have updated (drei, -1) and before anything places itself by the camera
 * (the names over the picture, -0.5; drei's Html, 0). Below 0, so React Three Fiber still does the drawing.
 */
const CAMERA_PRIORITY = -0.75;

const toVec = (vector: THREE.Vector3): Vec3 => [vector.x, vector.y, vector.z];

/**
 * Moves the camera when the view asks: named views, framing a part, the gizmo axes, numpad orbit
 * steps and zoom. Moves swing around the target with an eased curve (instant for reduced motion); a
 * move that interrupts another keeps the camera's speed rather than stopping it dead. Any orbit by the user cancels a move in progress. Config changes never move the camera, so
 * resizing the house does not make the view jump.
 */
export function CameraController({ config, orbitControlsRef, request, reducedMotion, limits, landExtent }: CameraControllerProps) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const scene = useThree((state) => state.scene);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const configRef = useRef(config);
  configRef.current = config;
  const initializedRef = useRef(false);
  const handledRef = useRef<number | null>(null);
  /** The last 'look', while the camera is still on what it asked for: a new picture size fits it again. */
  const lookRef = useRef<({ kind: 'look' } & LookRequest) | null>(null);
  /** How that look was last fitted. */
  const fittedRef = useRef<FittedView | null>(null);
  /** The camera holds a view the farmer may want kept: not after a named view was asked for. */
  const heldRef = useRef(false);
  /** A drag is under way: the camera is the farmer's until it ends. */
  const draggingRef = useRef(false);
  const waitingRef = useRef(false);
  const [released, setReleased] = useState(0);
  const transitionRef = useRef<{ from: View; to: View; elapsed: number; duration: number; slope: number } | null>(null);

  // The overview stands back in a narrow 3D view, so the whole shed and the grips at its ends are on screen.
  const viewFor = useCallback(
    (preset: CameraPreset): View => {
      const view = presetView(preset, configRef.current);
      if (preset !== 'auto' && preset !== 'overview' && preset !== 'welcome') return view;
      return fitOverviewToAspect(view, size.width / Math.max(size.height, 1), limits.maxDistance);
    },
    [size, limits]
  );

  const currentView = useCallback((): View => {
    const target = orbitControlsRef.current?.target ?? new THREE.Vector3();
    return { position: toVec(camera.position), target: toVec(target) };
  }, [camera, orbitControlsRef]);

  const apply = useCallback(
    (view: View) => {
      camera.position.set(...view.position);
      const controls = orbitControlsRef.current;
      if (controls) {
        controls.target.set(...view.target);
        controls.update();
      } else {
        camera.lookAt(...view.target);
      }
    },
    [camera, orbitControlsRef]
  );

  const moveTo = useCallback(
    (to: View) => {
      const from = currentView();
      const duration = transitionDuration(from, to, reducedMotion);
      if (duration <= 0) {
        transitionRef.current = null;
        apply(to);
      } else {
        // Taking over from a move still under way: carry its speed on instead of stopping and starting again.
        const running = transitionRef.current;
        const speed = running ? moveSpeed(running.from, running.to, running.duration, Math.min(running.elapsed / running.duration, 1), running.slope) : 0;
        transitionRef.current = { from, to, elapsed: 0, duration, slope: startSlope(speed, from, to, duration) };
      }
      invalidate();
    },
    [apply, currentView, invalidate, reducedMotion]
  );

  // The first view is set without a move; the controls may mount a moment after the camera.
  useFrame(() => {
    if (initializedRef.current || !orbitControlsRef.current) return;
    initializedRef.current = true;
    apply(viewFor('auto'));
  }, CAMERA_PRIORITY);

  // The user taking hold of the view stops a move in progress, so the camera never fights them.
  useEffect(() => {
    const controls = orbitControlsRef.current;
    if (!controls) return undefined;
    const stop = () => {
      transitionRef.current = null;
      draggingRef.current = true;
    };
    const letGo = () => {
      draggingRef.current = false;
      // What was asked for during the drag is done now.
      if (waitingRef.current) setReleased((count) => count + 1);
      waitingRef.current = false;
    };
    controls.addEventListener('start', stop);
    controls.addEventListener('end', letGo);
    return () => {
      controls.removeEventListener('start', stop);
      controls.removeEventListener('end', letGo);
    };
  });

  useEffect(() => {
    if (!request) return;
    const picture = `${size.width}x${size.height}`;
    const asked = handledRef.current !== request.id;
    // The picture changed shape under a view fitted to some ground (a panel opened beside it).
    const resized = !asked && lookRef.current !== null && fittedRef.current !== null && fittedRef.current.picture !== picture;
    if (!asked && !resized) return;
    if (draggingRef.current) {
      waitingRef.current = true;
      return;
    }
    handledRef.current = request.id;
    // A view asked for before the first frame takes the place of the opening one.
    if (orbitControlsRef.current) initializedRef.current = true;
    const current = currentView();
    const latest = configRef.current;
    const aspect = size.width / Math.max(size.height, 1);
    if (asked && request.kind === 'look') lookRef.current = request;

    if (resized || (asked && request.kind === 'look')) {
      const look = lookRef.current!;
      const fitted = fittedRef.current;
      // The view is opened, or a named view was taken since: from the angle it opens with.
      const fresh = asked && (!look.keep || !heldRef.current);
      const view = transitionRef.current?.to ?? current;
      const done = fitted && !fresh ? since(fitted, view) : null;
      const own = !fresh && fitted !== null && (fitted.own || done!.turned);
      if (!fresh && (!done || done.moved)) {
        // A zoom stays only if it had already put some of this very ground out of sight: they are looking at a part of it.
        // Any other view of theirs stays while it shows all of the ground.
        const stays = done?.zoomedIn
          ? sameGround(fitted!.box, look.box) && !inSight(camera, view, fitted!.box, fitted!.aspect, HIDDEN)
          : inSight(camera, view, look.box, aspect);
        if (stays) {
          if (fitted) fittedRef.current = { ...fitted, picture, aspect, box: look.box };
          return;
        }
      }
      const angle = own ? angleOf(view) : look;
      const next = fitBoxView(look.box, { fov: camera.fov, aspect, polar: angle.polar, azimuth: angle.azimuth, insets: insetsAt(look.insets, size.height, size.width) });
      const made = angleOf(next);
      // The orbit holds its distance within its limits.
      fittedRef.current = { ...made, distance: THREE.MathUtils.clamp(made.distance, limits.minDistance, limits.maxDistance), target: next.target, own, picture, aspect, box: look.box };
      heldRef.current = true;
      moveTo(next);
      return;
    }

    let next: View;
    switch (request.kind) {
      case 'preset':
      case 'frame': {
        // Another thing is looked at: the ground is no longer what the camera is on.
        lookRef.current = null;
        fittedRef.current = null;
        heldRef.current = request.kind === 'frame';
        if (request.kind === 'preset') {
          next = viewFor(request.preset);
          break;
        }
        const box = partBounds(scene, request.part ?? 'size', latest);
        next = frameView(current, { min: toVec(box.min), max: toVec(box.max) }, camera.fov, aspect, limits);
        break;
      }
      case 'axis':
        next = axisView(current, request.direction);
        break;
      case 'orbit':
        next = orbitView(current, request.azimuth * ORBIT_STEP, request.polar * ORBIT_STEP);
        break;
      case 'opposite':
        next = oppositeView(current);
        break;
      case 'zoom':
        next = zoomView(current, request.factor, limits, houseBox(latest));
        break;
      default:
        return;
    }
    moveTo(next);
  }, [request, released, camera, scene, size, limits, currentView, moveTo, viewFor, orbitControlsRef]);

  useFrame((_, delta) => {
    const transition = transitionRef.current;
    if (!transition) return;
    transition.elapsed += Math.min(delta, 0.1);
    const t = Math.min(transition.elapsed / transition.duration, 1);
    apply(interpolateView(transition.from, transition.to, easeFrom(t, transition.slope)));
    if (t >= 1) transitionRef.current = null;
    invalidate();
  }, CAMERA_PRIORITY);

  // From far off the near plane moves out too: with it close, flat ground a kilometre away would flicker.
  useFrame(() => {
    const away = camera.position.distanceTo(orbitControlsRef.current?.target ?? new THREE.Vector3());
    const near = landExtent ? THREE.MathUtils.clamp(away * 0.004, 0.1, 20) : 0.1;
    const far = landExtent ? Math.max(2000, away + landExtent * 6) : 2000;
    if (Math.abs(camera.near - near) < near * 0.1 && Math.abs(camera.far - far) < far * 0.05) return;
    Object.assign(camera, { near, far });
    camera.updateProjectionMatrix();
    invalidate();
  }, CAMERA_PRIORITY);

  return null;
}
