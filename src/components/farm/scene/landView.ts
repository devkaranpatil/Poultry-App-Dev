/**
 * What the camera frames on the farmer's land and over the open shed's floor, and how far the scene must reach for it.
 * Free of the canvas, so that a phone's frame can be checked by a test.
 */
import * as THREE from 'three';
import { sceneReach, type SceneReach } from '@/lib/sceneEnvironment';
import type { Vec3, View } from '@/lib/viewMath';
import type { LandFit } from '@/types/land';
import { groundOf, planTurned, plotInScene, type Ground } from './birdSpace';

export type Box = Ground;

/** The plot's long side over its widest shed: past this a shed is under some 8 px on a phone showing all of the plot. */
const FAR_RATIO = 40;
/** Ground shown beyond the sheds at the built corner. */
const AROUND = 15;

/**
 * The plot and its built corner in the scene's metres. `far`: the sheds would be a few pixels with all the plot in view,
 * so it is better to start at the corner they stand in (the rule places them from the low corner).
 */
export function groundBoxes(fit: LandFit, openHouseId: string, open?: { length: number; width: number }): { whole: Box; built: Box; far: boolean } {
  const at = plotInScene(fit, openHouseId);
  const { lengthM, widthM } = fit.plot;
  const plot = { x0: at.x - widthM / 2, x1: at.x + widthM / 2, z0: at.z - lengthM / 2, z1: at.z + lengthM / 2 };
  // An open shed with no place is drawn beside the plot, at the scene's origin, and has to be in the picture too.
  const off = open && !fit.placed.some((shed) => shed.houseId === openHouseId && shed.index === 0);
  const whole = off
    ? { x0: Math.min(plot.x0, -open.width / 2), x1: Math.max(plot.x1, open.width / 2), z0: Math.min(plot.z0, -open.length / 2), z1: Math.max(plot.z1, open.length / 2) }
    : plot;
  if (fit.placed.length === 0) return { whole, built: whole, far: false };
  const sheds = groundOf(fit.placed);
  const built = { x0: whole.x0, z0: whole.z0, x1: Math.min(whole.x1, at.x + sheds.x1 + AROUND), z1: Math.min(whole.z1, at.z + sheds.z1 + AROUND) };
  const area = (box: Box) => (box.x1 - box.x0) * (box.z1 - box.z0);
  const far = Math.max(lengthM, widthM) > FAR_RATIO * Math.max(...fit.placed.map((shed) => shed.widthM)) && area(built) < area(whole) * 0.4;
  return { whole, built, far };
}

/** The end of the shed by its door, where the squares start, with the blocks that stand beside it (BirdSpaceFloor). */
export function doorEnd({ length, width }: { length: number; width: number }, phone = false): Box {
  const deep = Math.min(length, phone ? 11 : Math.max(12, width * 1.6));
  // On a phone the words stand beside the blocks, and need the room.
  return { x0: -width / 2 - 1.5 - (phone ? 10 : 5), x1: width / 2 + 0.5, z0: length / 2 - deep, z1: length / 2 + (phone ? 1 : 2.5) };
}

/** Parts of the picture that other things cover, at the top, the bottom and the left. */
export interface Insets {
  top: number;
  bottom: number;
  left?: number;
  /** A box from the top right corner, in pixels, that names stay out of; the camera takes no notice of it. */
  corner?: { width: number; height: number };
}

export interface FitOptions {
  /** Vertical, in degrees. */
  fov: number;
  aspect: number;
  insets?: Insets;
  /** Angle down from straight up. */
  polar?: number;
  /** The side it is seen from; left out, the ground's long side is laid along the screen's. */
  azimuth?: number;
}

/** Room left at the sides. */
const SIDE = 0.95;

/** The most of a picture that may be taken as covered: in a very small one, something must be left to fit into. */
const MOST_COVERED = 0.75;

/** What is covered, given in pixels, as shares of a picture of this size. */
export function insetsAt(covered: Insets | undefined, height: number, width: number): Insets | undefined {
  if (!covered) return undefined;
  const tall = Math.max(height, 1);
  const scale = Math.min(1, (MOST_COVERED * tall) / Math.max(covered.top + covered.bottom, 1));
  return { top: (covered.top * scale) / tall, bottom: (covered.bottom * scale) / tall, left: (covered.left ?? 0) / Math.max(width, 1) };
}

/** The side the land is looked at from, so that left, right, near and far are those of the plan from above (LandPlan). */
export const planAzimuth = (plot: { lengthM: number; widthM: number }) => (planTurned(plot) ? -Math.PI / 2 : 0);

/** The view that has all of this ground inside the free part of the frame, its long side along the screen's long side. */
export function fitBoxView(box: Box, { fov, aspect, insets = { top: 0, bottom: 0 }, polar = 0.5, azimuth: from }: FitOptions): View {
  const [dx, dz] = [box.x1 - box.x0, box.z1 - box.z0];
  // Turned a quarter only when that lays the ground the way the free part of the screen lies: on a phone that part is
  // wider than it is tall, though the picture is not.
  const free = (aspect * (1 - (insets.left ?? 0))) / (1 - insets.top - insets.bottom);
  const azimuth = from ?? ((free < 1 ? dx > dz : dz > dx) ? Math.PI / 2 : 0);
  const tan = Math.tan((fov * Math.PI) / 360);
  const back: Vec3 = [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)];
  const right: Vec3 = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  const up: Vec3 = [-Math.cos(polar) * Math.sin(azimuth), Math.sin(polar), -Math.cos(polar) * Math.cos(azimuth)];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const centre: Vec3 = [(box.x0 + box.x1) / 2, 0, (box.z0 + box.z1) / 2];
  const points = [box.x0, box.x1].flatMap((x) => [box.z0, box.z1].map((z): Vec3 => [x - centre[0], 0, z - centre[2]]));
  /**
   * One way across the screen, whose free part runs from `low` to `high` (of -1 to 1). The target stands `shift`
   * distances away from the ground's middle, so that the middle shows in the middle of the free part.
   */
  const along = (axis: Vec3, low: number, high: number, span: number) => {
    const shift = ((low + high) / 2) * span;
    const distances = points.flatMap((p) => {
      const [at, near] = [dot(p, axis), dot(p, back)];
      // A point at distance D: depth = D - near, and on the screen = (at + shift * D) / (depth * span).
      return [(at + high * span * near) / (high * span - shift), (-at - low * span * near) / (shift - low * span)];
    });
    return { shift, distances };
  };
  const across = along(right, -SIDE + 2 * (insets.left ?? 0), SIDE, tan * aspect);
  const high = along(up, -1 + 2 * insets.bottom, 1 - 2 * insets.top, tan);
  const distance = Math.max(2, ...points.map((p) => dot(p, back)), ...across.distances, ...high.distances);
  const target = centre.map((v, i) => v - (right[i] * across.shift + up[i] * high.shift) * distance) as Vec3;
  return { position: target.map((v, i) => v + back[i] * distance) as Vec3, target };
}

/** The camera for a photo of this ground: all of it, with nothing kept free for what lies over the live picture. */
export function photoCamera(box: Box, live: THREE.PerspectiveCamera, aspect: number, azimuth: number): THREE.PerspectiveCamera {
  const view = fitBoxView(box, { fov: live.fov, aspect, polar: 0.45, azimuth });
  const camera = live.clone();
  camera.aspect = aspect;
  camera.position.set(...view.position);
  camera.lookAt(...view.target);
  camera.far = Math.max(live.far, camera.position.distanceTo(new THREE.Vector3(...view.target)) * 4);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

/** How far the lights, fog, ground and zoom reach for a farm on its land; as today while the plot is near the sheds. */
export function landReach(fit: LandFit, openHouseId: string, shed: { length: number; width: number }): SceneReach {
  const { whole } = groundBoxes(fit, openHouseId);
  const length = Math.max(shed.length, 2 * Math.max(Math.abs(whole.z0), Math.abs(whole.z1)));
  const width = Math.max(shed.width, 2 * Math.max(Math.abs(whole.x0), Math.abs(whole.x1)));
  const near = sceneReach(shed.length, shed.width);
  const wide = sceneReach(length, width);
  // The shadow's picture stays on the sheds: spread over hundreds of metres it would be blocks.
  return { ...wide, shadowHalf: Math.max(near.shadowHalf, Math.min(wide.shadowHalf, 160)) };
}
