import { useEffect } from 'react';
import { SceneCanvas } from '@/components/farm/scene/SceneCanvas';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import type { FarmConfig } from '@/types/farm';

const nothing = () => {};

/** The farm being talked about, in 3D: another option, or a change the guide offers, is built in front of the farmer. */
export default function ResultFarm3D({ config }: { config: FarmConfig }) {
  const controller = useSceneController({ config, isReady: true, showcase: true, selectedPart: null, onSelectedPartChange: nothing });
  const { requestCamera } = controller;
  const size = [config.length, config.width, config.shedCount, config.housingSystem].join();
  // A bigger or smaller farm is fitted to the frame again.
  useEffect(() => requestCamera({ kind: 'preset', preset: 'welcome' }), [size, requestCamera]);
  return (
    <div className="absolute inset-0 isolate [&_canvas]:![touch-action:pan-y]" data-testid="result-3d" data-birds={config.birdType} data-length={config.length} data-farming={config.farmingModel}>
      <SceneCanvas controller={controller} />
    </div>
  );
}
