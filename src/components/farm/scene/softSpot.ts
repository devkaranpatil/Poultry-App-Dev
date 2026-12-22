import * as THREE from 'three';

let spot: THREE.DataTexture | null = null;
/** A round white spot fading smoothly to nothing, in colour and alpha (shared, never disposed): glows and soft shade. */
export function softSpot(): THREE.DataTexture {
  if (spot) return spot;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.min(1, Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2));
      const v = Math.round(255 * (1 - r) ** 2);
      data.set([v, v, v, v], (y * size + x) * 4);
    }
  }
  spot = new THREE.DataTexture(data, size, size);
  spot.magFilter = spot.minFilter = THREE.LinearFilter;
  spot.needsUpdate = true;
  return spot;
}
