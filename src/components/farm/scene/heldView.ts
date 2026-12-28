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
  /** The picture's width over its height, to see what was in sight before it changed. */
  aspect: number;
  /** The ground it shows. */
  box: Box;
}

export function angleOf(view: View): { azimuth: number; polar: number; distance: number } {
  const [x, y, z] = view.position.map((v, i) => v - view.target[i]);
  const distance = Math.hypot(x, y, z);
  return { azimuth: Math.atan2(x, z), polar: Math.acos(THREE.MathUtils.clamp(y / (distance || 1), -1, 1)), distance };
}

/**
 * A fit is so tight that one notch of the wheel puts a corner a hair past the edge. Ground counts as out of sight by a
 * zoom only past this (of 1, the picture's edge).
 */
export const HIDDEN = 1.03;

/** All four corners of this ground are in the picture, this wide for its height, of a camera standing there. */
export function inSight(lens: THREE.PerspectiveCamera, view: View, box: Box, aspect: number, edge = 1): boolean {
  const camera = lens.clone();
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.position.set(...view.position);
  camera.lookAt(...view.target);
  camera.updateMatrixWorld();
  return [box.x0, box.x1].every((x) =>
    [box.z0, box.z1].every((z) => {
      const at = new THREE.Vector3(x, 0, z).project(camera);
      return Math.abs(at.x) <= edge && Math.abs(at.y) <= edge && at.z < 1;
    })
  );
}

/** What the farmer has done since: a turn changes the angle, a zoom the distance, a slide what is looked at. */
export function since(fitted: FittedView, view: View) {
  const now = angleOf(view);
  const around = Math.abs(THREE.MathUtils.euclideanModulo(now.azimuth - fitted.azimuth + Math.PI, 2 * Math.PI) - Math.PI);
  const turned = around > 0.01 || Math.abs(now.polar - fitted.polar) > 0.01;
  const slid = Math.hypot(...view.target.map((v, i) => v - fitted.target[i])) > 0.02 * fitted.distance;
  return { turned, zoomedIn: now.distance < fitted.distance * 0.99, moved: turned || slid || Math.abs(now.distance / fitted.distance - 1) > 0.02 };
}

/**
 * The same ground, give or take one step of an edit: no side has moved by more than this share of its longer side. A
 * longer shed shifts the plot by half a metre, as the scene is measured from the shed.
 */
const SHIFT = 0.05;
export function sameGround(a: Box, b: Box): boolean {
  const most = SHIFT * Math.max(a.x1 - a.x0, a.z1 - a.z0);
  return [a.x0 - b.x0, a.x1 - b.x1, a.z0 - b.z0, a.z1 - b.z1].every((by) => Math.abs(by) <= most);
}
