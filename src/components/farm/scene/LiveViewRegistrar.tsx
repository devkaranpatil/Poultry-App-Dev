import { useEffect, type MutableRefObject } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

export interface LiveView {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

/** Hands the running scene and camera to the dialog outside the canvas. */
export function LiveViewRegistrar({ view }: { view: MutableRefObject<LiveView | null> }) {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    view.current = camera instanceof THREE.PerspectiveCamera ? { scene, camera } : null;
    return () => {
      view.current = null;
    };
  }, [scene, camera, view]);
  return null;
}
