import { useCallback, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import type * as THREE from 'three';
import { stormStage, useDayClock, type DayClock } from '@/lib/dayClock';
import type { EnvironmentId, SceneReach } from '@/lib/sceneEnvironment';
import { SceneAmbience } from '../SceneAmbience';
import { EnvironmentBackdrop } from './EnvironmentBackdrop';
import { WeatherEffects } from './WeatherEffects';
import { SkyRig } from './SkyRig';
import { groundHeight, houseClearance, LANDSCAPE_LOOKS } from './environmentLooks';
import { liveSky } from './liveSky';

type RenderQuality = 'high' | 'balanced' | 'lite';

interface SceneEnvironmentProps {
  /** The landscape around the house (from the location, or the grower's pick). */
  environment: EnvironmentId;
  /** The hour and the weather. The 3D view looks the same in the light and dark themes: this sets the mood. */
  clock: DayClock;
  quality: RenderQuality;
  /** How far the lights, fog and ground must reach for this house (see sceneReach). */
  reach: SceneReach;
  length: number;
  width: number;
  /** The ground all the sheds of the farm take; trees and hills stay off it. */
  yard: { length: number; width: number };
  /** Looking at all the land, which haze must not hide. */
  clear?: boolean;
}

/**
 * Everything around the shed: sky, lights, fog, the ground and the living backdrop. The shed itself is drawn by
 * FarmModel; this sets the place it stands in. The sky and lights are SkyRig's, moved by the day clock; the landscape
 * (group `environment-<id>`) is the land, whose materials read the light from liveSky.
 */
export function SceneEnvironment({ environment, clock, quality, reach, length, width, yard, clear: unhazed }: SceneEnvironmentProps) {
  const land = LANDSCAPE_LOOKS[environment];
  const snowing = useDayClock(clock, (state) => state.veil === 'snow');
  const raining = useDayClock(clock, (state) => state.veil !== 'snow' && !['clear', 'cloudy'].includes(stormStage(state.storm)));
  const clear = houseClearance(Math.ceil(yard.length / 5) * 5, Math.ceil(yard.width / 5) * 5);
  const groundAt = useCallback((x: number, z: number) => groundHeight(land, x, z, clear.flat), [land, clear.flat]);
  const grid = useRef<THREE.Group>(null);
  // The grid is unlit, so it would glow over dark or wet ground.
  useFrame(() => {
    if (grid.current) grid.current.visible = liveSky.shade > 0.93 && liveSky.uWet.value < 0.05;
  });

  return (
    <>
      <SkyRig clock={clock} environment={environment} quality={quality} reach={reach} clear={unhazed} />
      <group name={`environment-${environment}`}>
        {/* Over hundreds of metres the two-metre lines would only shimmer. */}
        {land.grid && reach.extent <= 400 && (
          // A faint grid near the house, in the soil's own colour, for a sense of scale.
          <group ref={grid}>
            <Grid
              position={[0, -0.02, 0]}
              args={[reach.grid, reach.grid]}
              cellSize={quality === 'lite' ? 2.5 : 2}
              cellThickness={0.45}
              cellColor={land.grid.cell}
              sectionSize={10}
              sectionThickness={0.9}
              sectionColor={land.grid.section}
              fadeDistance={Math.max(70, reach.extent * 1.1)}
              fadeStrength={1.5}
            />
          </group>
        )}
        <WeatherEffects weather={snowing ? 'snow' : raining ? 'rain' : 'clear'} quality={quality} reach={reach} halfWidth={width / 2} halfLength={length / 2} />
        <EnvironmentBackdrop environment={environment} quality={quality} reach={reach} length={yard.length} width={yard.width} />
        <SceneAmbience length={length} width={width} quality={quality} grassColors={land.grass} grassDensity={snowing ? 0 : land.grassDensity} groundAt={groundAt} />
      </group>
    </>
  );
}
