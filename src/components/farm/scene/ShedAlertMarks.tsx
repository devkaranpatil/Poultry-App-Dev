import { Html } from '@react-three/drei';
import { useI18n } from '@/context/I18nContext';
import type { PlacedShed } from '@/lib/farmYard';
import type { FarmConfig } from '@/types/farm';
import { alertPlaces, alertSpots, type SceneAlerts } from './alertSpots';

export type { SceneAlerts };

export function ShedAlertMarks({ config, placed, alerts }: { config: Pick<FarmConfig, 'id' | 'birdType' | 'ridgeHeight'>; placed: PlacedShed[]; alerts: SceneAlerts }) {
  const { t } = useI18n();
  return alertSpots(alertPlaces(config, placed), alerts, t).map(({ id, at, node }) => (
    <Html key={id} center position={at} zIndexRange={[16, 0]}>
      {node}
    </Html>
  ));
}
