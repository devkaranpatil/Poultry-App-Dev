import { Html } from '@react-three/drei';
import { useI18n } from '@/context/I18nContext';
import type { FarmConfig } from '@/types/farm';
import { partSpots, type ModelPart } from './partSpots';

export type { ModelPart };

export function PartLabels({ config, opened, onOpen }: { config: FarmConfig; opened: ModelPart | null; onOpen: (part: ModelPart) => void }) {
  const { t } = useI18n();
  return partSpots(config, opened, onOpen, t).map(({ part, at, node }) => (
    <Html key={part} center position={at} zIndexRange={[15, 0]}>
      {node}
    </Html>
  ));
}
