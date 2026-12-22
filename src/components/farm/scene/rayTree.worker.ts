import { BufferAttribute, BufferGeometry } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

/** Sorts the photo's triangles into a search tree off the page's own thread: it takes a few seconds for a full shed. */
self.onmessage = ({ data }: MessageEvent<Float32Array>) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data, 3));
  const tree = MeshBVH.serialize(new MeshBVH(geometry, { maxLeafTris: 4, verbose: false }), { cloneBuffers: false });
  self.postMessage({ roots: tree.roots, index: tree.index });
};
