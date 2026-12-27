import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { doorEnd, fitBoxView, groundBoxes, insetsAt, landReach, type Box } from '@/components/farm/scene/landView';
import { fitOnLand } from '@/lib/landFit';
import { sceneReach } from '@/lib/sceneEnvironment';
import type { HouseFootprint } from '@/types/land';

const house = (id: string, shedCount = 1, length = 45, width = 7.6): HouseFootprint => ({ id, birdType: 'broiler', shedCount, length, width, birds: 1000 * shedCount });
const PHONE = 360 / 460;
const INSETS = { top: 0.18, bottom: 0.2 };

describe('what covers a short picture', () => {
  it('is more of it: the card at the top covers a larger share', () => {
    const insets = { top: 0.29, bottom: 0.37, short: { top: 0.38, bottom: 0.28 } };
    expect(insetsAt(insets, 405)).toBe(insets);
    expect(insetsAt(insets, 210)).toBe(insets.short);
    expect(insetsAt({ top: 0.14, bottom: 0.1 }, 210)).toEqual({ top: 0.14, bottom: 0.1 });
    expect(insetsAt(undefined, 210)).toBeUndefined();
  });

  it('keeps a column of fixed width clear, a larger share of a narrower picture', () => {
    const insets = { top: 0.14, bottom: 0.1, leftPx: 300 };
    expect(insetsAt(insets, 600, 1200)).toMatchObject({ left: 0.25 });
    expect(insetsAt(insets, 600, 900)!.left).toBeCloseTo(1 / 3);
  });
});

/** Where the corners of the box land on the screen, from -1 to 1. */
function corners(box: Box, aspect: number, fov = 45, left = 0) {
  const view = fitBoxView(box, { fov, aspect, insets: { ...INSETS, left } });
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1e7);
  camera.position.set(...view.position);
  camera.lookAt(...view.target);
  camera.updateMatrixWorld();
  return { view, at: [box.x0, box.x1].flatMap((x) => [box.z0, box.z1].map((z) => new THREE.Vector3(x, 0, z).project(camera))) };
}

function framed(box: Box, aspect: number) {
  const { at, view } = corners(box, aspect);
  for (const p of at) {
    expect(Math.abs(p.x)).toBeLessThanOrEqual(0.96);
    expect(p.y).toBeLessThanOrEqual(1 - 2 * INSETS.top + 0.01);
    expect(p.y).toBeGreaterThanOrEqual(-1 + 2 * INSETS.bottom - 0.01);
    expect(Math.abs(p.z)).toBeLessThan(1);
  }
  // As near as that allows: the picture is used.
  const most = Math.max(...at.map((p) => Math.abs(p.x) / 0.96), ...at.map((p) => (p.y > 0 ? p.y / (1 - 2 * INSETS.top) : -p.y / (1 - 2 * INSETS.bottom))));
  expect(most).toBeGreaterThan(0.9);
  return view;
}

describe('the whole land in the frame', () => {
  it('keeps clear of the column of words at the left', () => {
    for (const box of [{ x0: -5, x1: 395, z0: -8, z1: 7 }, { x0: -50, x1: 50, z0: -100, z1: 100 }]) {
      const { at } = corners(box, 2.4, 45, 0.24);
      for (const p of at) {
        expect(p.x).toBeGreaterThanOrEqual(-0.95 + 0.48 - 0.01);
        expect(p.x).toBeLessThanOrEqual(0.96);
      }
    }
  });

  const ten = Array.from({ length: 10 }, (_, i) => house(`h${i + 1}`, 2, 60));
  it.each([
    ['ten houses', { areaSqm: 48600, lengthM: 180, widthM: 270 }, ten],
    ['a long narrow plot', { areaSqm: 6000, lengthM: 400, widthM: 15 }, [house('h1', 2)]],
    ['a long narrow plot given the other way', { areaSqm: 6000, lengthM: 15, widthM: 400 }, [house('h1', 2)]],
    ['500 acres', { areaSqm: 2023430 }, [house('h1')]],
  ])('%s, on a phone and on a laptop', (_, land, houses) => {
    const fit = fitOnLand(land, houses);
    const { whole } = groundBoxes(fit, 'h1');
    expect(whole.x1 - whole.x0).toBeCloseTo(fit.plot.widthM, 6);
    expect(whole.z1 - whole.z0).toBeCloseTo(fit.plot.lengthM, 6);
    framed(whole, PHONE);
    framed(whole, 1280 / 700);
  });
});

describe('large land', () => {
  it('starts at the built corner where the sheds would be a few pixels', () => {
    for (const acres of [100, 500]) {
      const fit = fitOnLand({ areaSqm: acres * 4046.86 }, [house('h1', 3)]);
      const { whole, built, far } = groundBoxes(fit, 'h1');
      expect(far).toBe(true);
      // From the plot's own corner, all the sheds, and not the whole plot.
      expect(built.x0).toBeCloseTo(whole.x0, 6);
      expect(built.z0).toBeCloseTo(whole.z0, 6);
      for (const shed of fit.placed) {
        const x = shed.x - fit.placed[0].x;
        expect(x + shed.widthM / 2).toBeLessThanOrEqual(built.x1);
      }
      expect((built.x1 - built.x0) * (built.z1 - built.z0)).toBeLessThan((whole.x1 - whole.x0) * (whole.z1 - whole.z0) * 0.25);
    }
  });

  it('shows a small plot whole', () => {
    expect(groundBoxes(fitOnLand({ areaSqm: 4046.86 }, [house('h1', 2)]), 'h1').far).toBe(false);
    expect(groundBoxes(fitOnLand({ areaSqm: 48600, lengthM: 180, widthM: 270 }, [house('h1', 10, 60)]), 'h1').far).toBe(false);
  });

  it('has no built corner when nothing could be placed', () => {
    const fit = fitOnLand({ areaSqm: 2023430, lengthM: 10000, widthM: 12 }, [house('h1')]);
    expect(fit.placed).toHaveLength(0);
    expect(groundBoxes(fit, 'h1').far).toBe(false);
  });

  it('reaches as far as the plot does, with shadows kept sharp near the sheds', () => {
    const base = sceneReach(45, 7.6);
    const fit = fitOnLand({ areaSqm: 2023430 }, [house('h1')]);
    const reach = landReach(fit, 'h1', { length: 45, width: 7.6 });
    const { whole } = groundBoxes(fit, 'h1');
    expect(reach.extent).toBeGreaterThanOrEqual(Math.max(Math.abs(whole.x0), Math.abs(whole.x1), Math.abs(whole.z0), Math.abs(whole.z1)));
    const view = fitBoxView(whole, { fov: 45, aspect: PHONE, insets: INSETS });
    const distance = Math.hypot(...view.position.map((v, i) => v - view.target[i]));
    expect(reach.maxDistance).toBeGreaterThan(distance);
    expect(reach.shadowHalf).toBeLessThanOrEqual(160);
    expect(reach.shadowHalf).toBeGreaterThanOrEqual(base.shadowHalf);
  });

  it('keeps the reach of today on a small plot', () => {
    const fit = fitOnLand({ areaSqm: 1000 }, [house('h1', 1, 14, 7)]);
    expect(landReach(fit, 'h1', { length: 14, width: 7 })).toEqual(sceneReach(14, 7));
  });
});

describe('the door end of the open shed, for the birds’ space', () => {
  it('takes in the blocks beside the shed and the first metres of the floor', () => {
    const box = doorEnd({ length: 60, width: 7.6 });
    expect(box.x0).toBeLessThan(-3.8 - 4);
    expect(box.x1).toBeGreaterThanOrEqual(3.8);
    expect(box.z1).toBeGreaterThanOrEqual(30);
    expect(box.z1 - box.z0).toBeLessThanOrEqual(20);
    expect(doorEnd({ length: 6, width: 4 }).z0).toBeCloseTo(-3, 6);
  });
});
