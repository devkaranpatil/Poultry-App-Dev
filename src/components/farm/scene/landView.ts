/**
 * What the camera frames on the farmer's land and over the open shed's floor, and how far the scene must reach for it.
 * Free of the canvas, so that a phone's frame can be checked by a test.
 */
import { sceneReach, type SceneReach } from '@/lib/sceneEnvironment';
import type { Vec3, View } from '@/lib/viewMath';
import type { LandFit } from '@/types/land';
import { groundOf, plotInScene, type Ground } from './birdSpace';

export type Box = Ground;

/** The plot's long side over its widest shed: past this a shed is under some 8 px on a phone showing all of the plot. */
const FAR_RATIO = 40;
/** Ground shown beyond the sheds at the built corner. */
const AROUND = 15;

/**
 * The plot and its built corner in the scene's metres. `far`: the sheds would be a few pixels with all the plot in view,
 * so it is better to start at the corner they stand in (the rule places them from the low corner).
 */
export function groundBoxes(fit: LandFit, openHouseId: string): { whole: Box; built: Box; far: boolean } {
  const at = plotInScene(fit, openHouseId);
  const { lengthM, widthM } = fit.plot;
  const whole = { x0: at.x - widthM / 2, x1: at.x + widthM / 2, z0: at.z - lengthM / 2, z1: at.z + lengthM / 2 };
  if (fit.placed.length === 0) return { whole, built: whole, far: false };
  const sheds = groundOf(fit.placed);
  const built = { x0: whole.x0, z0: whole.z0, x1: Math.min(whole.x1, at.x + sheds.x1 + AROUND), z1: Math.min(whole.z1, at.z + sheds.z1 + AROUND) };
  const area = (box: Box) => (box.x1 - box.x0) * (box.z1 - box.z0);
  const far = Math.max(lengthM, widthM) > FAR_RATIO * Math.max(...fit.placed.map((shed) => shed.widthM)) && area(built) < area(whole) * 0.4;
  return { whole, built, far };
}

/** The end of the shed by its door, where the squares start, with the blocks that stand beside it (BirdSpaceFloor). */
export function doorEnd({ length, width }: { length: number; width: number }): Box {
  const deep = Math.min(length, Math.max(12, width * 1.6));
  return { x0: -width / 2 - 1.5 - 5, x1: width / 2 + 0.5, z0: length / 2 - deep, z1: length / 2 + 2.5 };
}

export interface FitOptions {
  /** Vertical, in degrees. */
  fov: number;
  aspect: number;
  /** Parts of the picture's height that other things cover, at its top and its bottom. */
  insets?: { top: number; bottom: number };
  /** Angle down from straight up. */
  polar?: number;
}

/** Room left at the sides. */
const SIDE = 0.95;

/** The view that has all of this ground inside the frame, the long side of the ground along the long side of the screen. */
export function fitBoxView(box: Box, { fov, aspect, insets = { top: 0, bottom: 0 }, polar = 0.5 }: FitOptions): View {
  const [dx, dz] = [box.x1 - box.x0, box.z1 - box.z0];
  // Turned a quarter only when that lays the ground the way the screen lies.
  const azimuth = (aspect < 1 ? dx > dz : dz > dx) ? Math.PI / 2 : 0;
  const tan = Math.tan((fov * Math.PI) / 360);
  const back: Vec3 = [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)];
  const right: Vec3 = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  const up: Vec3 = [-Math.cos(polar) * Math.sin(azimuth), Math.sin(polar), -Math.cos(polar) * Math.cos(azimuth)];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // The free part of the picture, from -1 (bottom) to 1 (top), and its middle.
  const [low, high] = [-1 + 2 * insets.bottom, 1 - 2 * insets.top];
  const [middle, half] = [(low + high) / 2, (high - low) / 2];
  const centre: Vec3 = [(box.x0 + box.x1) / 2, 0, (box.z0 + box.z1) / 2];
  const points = [box.x0, box.x1].flatMap((x) => [box.z0, box.z1].map((z): Vec3 => [x - centre[0], 0, z - centre[2]]));
  // The target lies `lift` distances below the ground's middle on the screen, so that the middle shows at `middle`.
  const lift = middle * tan;
  const distance = Math.max(
    2,
    ...points.flatMap((p) => {
      const [x, y, near] = [dot(p, right), dot(p, up), dot(p, back)];
      // A point at distance D: depth = D - near, and up on the screen = (y + lift * D) / (depth * tan).
      return [
        near + Math.abs(x) / (SIDE * aspect * tan),
        (y + (middle + half) * tan * near) / ((middle + half) * tan - lift),
        (-y - (middle - half) * tan * near) / (lift - (middle - half) * tan),
      ];
    })
  );
  const target = centre.map((v, i) => v - up[i] * lift * distance) as Vec3;
  return { position: target.map((v, i) => v + back[i] * distance) as Vec3, target };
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
