/**
 * A view fitted to some ground, and what the farmer has done to it since: turned it (the angle differs), zoomed in (they
 * stand closer) or moved it at all. So that an edit or a new picture size can leave their view, or fit again from their
 * angle. Free of the canvas.
 */
import * as THREE from 'three';
import type { Vec3, View } from '@/lib/viewMath';
import type { Box } from './landView';

/** The fitted view as it was made: the angle it was seen from, how far off, and the picture's size. */
export interface FittedView {
  azimuth: number;
  polar: number;
  distance: number;
  target: Vec3;
  /** Its angle is the farmer's, not the one the view opens with. */
  own: boolean;
  picture: string;
}

export function angleOf(view: View): { azimuth: number; polar: number; distance: number } {
  const [x, y, z] = view.position.map((v, i) => v - view.target[i]);
  const distance = Math.hypot(x, y, z);
  return { azimuth: Math.atan2(x, z), polar: Math.acos(THREE.MathUtils.clamp(y / (distance || 1), -1, 1)), distance };
}

/** All four corners of this ground are in the picture of a camera standing there. */
export function inSight(lens: THREE.PerspectiveCamera, view: View, box: Box): boolean {
  const camera = lens.clone();
  camera.position.set(...view.position);
  camera.lookAt(...view.target);
  camera.updateMatrixWorld();
  return [box.x0, box.x1].every((x) =>
    [box.z0, box.z1].every((z) => {
      const at = new THREE.Vector3(x, 0, z).project(camera);
      return Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1 && at.z < 1;
    })
  );
}

/** What the farmer has done since: a turn changes the angle, a zoom the distance, a slide what is looked at. */
export function since(fitted: FittedView, view: View) {
  const now = angleOf(view);
  const around = Math.abs(THREE.MathUtils.euclideanModulo(now.azimuth - fitted.azimuth + Math.PI, 2 * Math.PI) - Math.PI);
  const turned = around > 0.01 || Math.abs(now.polar - fitted.polar) > 0.01;
  const slid = Math.hypot(...view.target.map((v, i) => v - fitted.target[i])) > 0.02 * fitted.distance;
  return { turned, zoomedIn: now.distance < fitted.distance * 0.97, moved: turned || slid || Math.abs(now.distance / fitted.distance - 1) > 0.02 };
}

export const onGround = ([x, , z]: Vec3, box: Box) => x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1;
