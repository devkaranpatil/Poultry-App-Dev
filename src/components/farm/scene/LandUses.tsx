import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pieceGround, type LandPieces, type Piece } from '@/lib/landPieces';
import { InstanceSet } from './instanceSet';
import { InstancedPart } from './instancing';
import { geo } from './sceneGeometry';
import type { RenderQuality } from './shedLayout';
import { useDisposal } from './structureHelpers';

/**
 * The kept ground in 3D: rows of the crops with their drip lines or sprinklers, the pond, the road and the home. It is
 * drawn in the plot's own metres, so it goes inside the group that holds the plot (LandGround). Nothing moves, so no
 * work is done between frames.
 */

/** The most instances drawn for all the pieces together. */
const CAP: Record<RenderQuality, number> = { high: 4000, balanced: 2400, lite: 1000 };
/** The most drip lines and sprinklers of one piece. */
const LINES: Record<RenderQuality, number> = { high: 60, balanced: 36, lite: 16 };

type CropLook = 'low' | 'middle' | 'tall' | 'rice';
/** The look of a crop by its id (shared/crop-norms.json); a crop not named here is a low one. */
const LOOKS = new Map<string, CropLook>([['sugarcane', 'tall'], ['maize', 'tall'], ['sorghum', 'tall'], ['sunflower', 'tall'], ['cotton', 'middle'], ['rice', 'rice']]);
const lookOf = (crop = ''): CropLook => LOOKS.get(crop) ?? 'low';

/** Metres between rows and the length of one drawn piece of a row, on a small field; both grow on a large one. */
const ROWS: Record<CropLook, { set: 'low' | 'tall' | 'rice'; apart: number; long: number; high: number; color: string }> = {
  low: { set: 'low', apart: 1.2, long: 3, high: 0.6, color: '#3f8f34' },
  middle: { set: 'low', apart: 1.4, long: 3, high: 1.2, color: '#5d8f57' },
  tall: { set: 'tall', apart: 1.6, long: 3, high: 2.2, color: '#86a23c' },
  rice: { set: 'rice', apart: 0.9, long: 2.5, high: 0.5, color: '#a6d04f' },
};

const SOIL = '#8a6a45';
const PADDY = '#6f6247';
const WATER = '#3d86a8';
const BANK = '#a2906c';
const ROAD = '#8f877a';
const RUT = '#5f584d';
const YARD = '#b9a57e';
const WALL = '#e4ddcf';
const ROOF = '#a4503a';
const DOOR = '#5b4330';
const PIPE = '#22262a';
const SPRAY = '#bfe3f2';

/** A short piece of a row of plants, filling a box of 1 by 1 by 1 that stands on y = 0. */
function rowOfPlants(plants: number, plant: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const made = Array.from({ length: plants }, (_, i) => {
    const one = plant();
    // Every other plant a little lower, so a row does not look ruled.
    // Wider than its share, so neighbours meet and the row does not read as dots from far off.
    one.applyMatrix4(new THREE.Matrix4().makeScale(1.2 / plants, i % 2 ? 0.8 : 1, 1));
    one.translate(((i + 0.5) / plants - 0.5) * (1 - 0.2 / plants), 0, 0);
    return one;
  });
  const merged = mergeGeometries(made);
  for (const each of made) each.dispose();
  return merged;
}
const clump = () => new THREE.OctahedronGeometry(0.5).translate(0, 0.5, 0);
const stalk = () => new THREE.ConeGeometry(0.5, 1, 4, 1, true).translate(0, 0.5, 0);

interface Sets {
  soil: InstanceSet;
  water: InstanceSet;
  lines: InstanceSet;
  spray: InstanceSet;
  roof: InstanceSet;
  low: InstanceSet;
  tall: InstanceSet;
  rice: InstanceSet;
}

/** A flat slab over a piece of ground, its top at `top`. */
const slab = (set: InstanceSet, x: number, z: number, widthM: number, lengthM: number, top: number, color: string, thick = 0.02) =>
  set.add([x, top - thick / 2, z], [widthM, thick, lengthM], color);

/** Rows run along the piece's long side: `place` turns a place along and across the rows into the plot's x and z. */
function rowsOf({ x, z, widthM, lengthM }: Piece) {
  const alongX = widthM >= lengthM;
  const [long, deep] = alongX ? [widthM, lengthM] : [lengthM, widthM];
  return {
    long,
    deep,
    yaw: alongX ? 0 : Math.PI / 2,
    place: (along: number, across: number): [number, number] => (alongX ? [x - long / 2 + along, z - deep / 2 + across] : [x - deep / 2 + across, z - long / 2 + along]),
    /** The size on x and z of something `a` long along the rows and `d` deep across them. */
    size: (a: number, d: number): [number, number] => (alongX ? [a, d] : [d, a]),
  };
}

/**
 * A line beside each of the piece's `count` rows, in the gap before it: under the plants it would not be seen. Rows fill
 * the middle three quarters of their step at most (cropRows). With more rows than lines, only some rows have theirs.
 */
function dripLines(sets: Sets, piece: Piece, count: number, most: number) {
  const rows = rowsOf(piece);
  const step = rows.deep / count;
  const lines = Math.min(count, most);
  for (let i = 0; i < lines; i += 1) {
    const [x, z] = rows.place(rows.long / 2, step * (Math.floor((i * count) / lines) + 0.06));
    slab(sets.lines, x, z, ...rows.size(rows.long * 0.98, step * 0.1), 0.06, PIPE, 0.05);
  }
}

function watering(sets: Sets, piece: Piece, quality: RenderQuality) {
  const rows = rowsOf(piece);
  if (piece.irrigation === 'sprinkler') {
    const apart = Math.max(10, Math.sqrt(piece.areaSqm / LINES[quality]));
    const across = Math.max(1, Math.round(rows.deep / apart));
    const along = Math.max(1, Math.min(Math.floor(LINES[quality] / across) || 1, Math.round(rows.long / apart)));
    // The wet circle round a head: small enough that the crop is still the picture.
    const reach = Math.min(4, 0.3 * Math.min(rows.long / along, rows.deep / across));
    const high = ROWS[lookOf(piece.crop)].high + 0.4;
    for (let i = 0; i < along; i += 1) {
      for (let j = 0; j < Math.min(across, LINES[quality]); j += 1) {
        const [x, z] = rows.place((rows.long * (i + 0.5)) / along, (rows.deep * (j + 0.5)) / across);
        const thick = Math.max(0.08, reach * 0.04);
        sets.lines.add([x, high / 2, z], [thick, high, thick], PIPE);
        sets.spray.add([x, high, z], [reach, 0.04, reach], SPRAY);
      }
    }
  }
}

function pond(sets: Sets, { x, z, widthM, lengthM }: Piece) {
  const bank = Math.min(widthM, lengthM) * 0.1;
  slab(sets.water, x, z, widthM - 2 * bank, lengthM - 2 * bank, 0.08, WATER);
  for (const side of [-1, 1]) {
    slab(sets.lines, x + (side * (widthM - bank)) / 2, z, bank, lengthM, 0.3, BANK, 0.3);
    slab(sets.lines, x, z + (side * (lengthM - bank)) / 2, widthM - 2 * bank, bank, 0.3, BANK, 0.3);
  }
}

function road(sets: Sets, piece: Piece) {
  const rows = rowsOf(piece);
  slab(sets.soil, piece.x, piece.z, piece.widthM, piece.lengthM, 0, ROAD);
  // Two wheel tracks, so it reads as a road and not as bare ground.
  const gap = Math.min(1.7, rows.deep * 0.4);
  for (const side of [-1, 1]) {
    const [x, z] = rows.place(rows.long / 2, rows.deep / 2 + (side * gap) / 2);
    slab(sets.lines, x, z, ...rows.size(rows.long * 0.98, gap * 0.25), 0.04, RUT);
  }
}

function home(sets: Sets, { x, z, widthM, lengthM }: Piece) {
  slab(sets.soil, x, z, widthM, lengthM, 0, YARD);
  const w = Math.min(7, widthM * 0.6);
  const l = Math.min(9, lengthM * 0.6);
  const high = Math.min(3, Math.min(w, l) * 0.6);
  sets.lines.add([x, high / 2, z], [w, high, l], WALL);
  sets.lines.add([x, high * 0.35, z + l / 2], [Math.min(1.1, w * 0.3), high * 0.7, 0.08], DOOR);
  // The four-sided cone is turned in its own shape, so it sits square on the walls however it is stretched.
  const eaves = 1.15 / Math.SQRT2;
  sets.roof.add([x, high * 1.3, z], [w * eaves, high * 0.6, l * eaves], ROOF);
}

/** The rows of every crop, sharing `budget` instances: a field too large for it gets rows further apart and longer. */
function cropRows(sets: Sets, crops: Piece[], budget: number, quality: RenderQuality) {
  const wanted = crops.map((piece) => piece.areaSqm / (ROWS[lookOf(piece.crop)].apart * ROWS[lookOf(piece.crop)].long));
  const total = wanted.reduce((sum, each) => sum + each, 0);
  crops.forEach((piece, n) => {
    const look = lookOf(piece.crop);
    const { set, apart, long, high, color } = ROWS[look];
    const share = Math.max(1, total > budget ? Math.floor((budget * wanted[n]) / total) : Math.ceil(wanted[n]));
    const grown = Math.max(1, Math.sqrt(wanted[n] / share));
    const rows = rowsOf(piece);
    const count = Math.max(1, Math.min(share, Math.floor(rows.deep / (apart * grown))));
    const each = Math.max(1, Math.min(Math.floor(share / count), Math.round(rows.long / (long * grown))));
    const [step, length] = [rows.deep / count, rows.long / each];
    const thick = Math.min(step * 0.75, apart * grown * 0.75);
    if (piece.irrigation === 'drip') dripLines(sets, piece, count, LINES[quality]);
    for (let i = 0; i < count; i += 1) {
      for (let j = 0; j < each; j += 1) {
        const [x, z] = rows.place(length * (j + 0.5), step * (i + 0.5));
        sets[set].add([x, 0, z], [length * 0.96, high * Math.min(grown, 2), thick], color, rows.yaw);
      }
    }
  });
}

function planted(pieces: LandPieces, quality: RenderQuality): Sets {
  const set = () => new InstanceSet();
  const sets: Sets = { soil: set(), water: set(), lines: set(), spray: set(), roof: set(), low: set(), tall: set(), rice: set() };
  const crops = pieces.uses.filter((piece) => piece.kind === 'crop');
  for (const piece of pieces.uses) {
    if (piece.kind === 'pond') pond(sets, piece);
    if (piece.kind === 'road') road(sets, piece);
    if (piece.kind === 'home') home(sets, piece);
    if (piece.kind !== 'crop') continue;
    const ground = pieceGround(piece);
    const rice = lookOf(piece.crop) === 'rice';
    slab(sets.soil, piece.x, piece.z, ground.x1 - ground.x0, ground.z1 - ground.z0, 0, rice ? PADDY : SOIL);
    if (rice) slab(sets.water, piece.x, piece.z, piece.widthM * 0.98, piece.lengthM * 0.98, 0.07, WATER);
    watering(sets, piece, quality);
  }
  // The rows get what is left, so the whole stays inside the cap whatever else is drawn.
  const used = Object.values(sets).reduce((sum, each: InstanceSet) => sum + each.count, 0);
  const piped = crops.filter((piece) => piece.irrigation === 'drip').length * LINES[quality];
  cropRows(sets, crops, CAP[quality] - used - piped, quality);
  return sets;
}

export function LandUses({ pieces, quality }: { pieces: LandPieces; quality: RenderQuality }) {
  const sets = useMemo(() => planted(pieces, quality), [pieces, quality]);

  const kit = useMemo(() => {
    // Pulled towards the camera, so far away the ground does not flicker through the soil. Water and plants are pulled
    // further, or on very large land the soil would be drawn over them.
    const pulled = (step: number) => ({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -step, polygonOffsetUnits: -2 * step });
    return {
      soil: new THREE.MeshStandardMaterial(pulled(2)),
      water: new THREE.MeshStandardMaterial({ ...pulled(4), roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.8, depthWrite: false }),
      solid: new THREE.MeshStandardMaterial(pulled(5)),
      plants: new THREE.MeshStandardMaterial({ ...pulled(5), flatShading: true, side: THREE.DoubleSide }),
      spray: new THREE.MeshStandardMaterial({ roughness: 0.4, transparent: true, opacity: 0.28, depthWrite: false }),
      low: rowOfPlants(5, clump),
      tall: rowOfPlants(6, stalk),
      rice: rowOfPlants(8, stalk),
      roof: new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4),
    };
  }, []);
  const items = useMemo(() => Object.values(kit), [kit]);
  useDisposal(items);

  const shadow = quality !== 'lite';
  const part = (name: string, set: InstanceSet, geometry: THREE.BufferGeometry, material: THREE.Material) => (
    <InstancedPart name={name} set={set} geometry={geometry} material={material} receiveShadow={shadow} />
  );
  return (
    <group name="land-uses">
      {part('land-use-soil', sets.soil, geo.box(), kit.soil)}
      {part('land-use-water', sets.water, geo.box(), kit.water)}
      {part('land-use-lines', sets.lines, geo.box(), kit.solid)}
      {part('land-use-spray', sets.spray, geo.cylinderRound(), kit.spray)}
      {part('land-use-roof', sets.roof, kit.roof, kit.solid)}
      {part('land-crop-low', sets.low, kit.low, kit.plants)}
      {part('land-crop-tall', sets.tall, kit.tall, kit.plants)}
      {part('land-crop-rice', sets.rice, kit.rice, kit.plants)}
    </group>
  );
}
