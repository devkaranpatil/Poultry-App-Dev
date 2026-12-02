import { AlertTriangle } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import type { PlanLimit } from '@/types/plan';
import { limitMessage } from './limitText';

export function LimitList({ limits }: { limits: PlanLimit[] }) {
  const { t } = useI18n();
  return (
    <ul className="space-y-2">
      {limits.map((limit, i) => (
        <li key={`${limit.code}-${i}`} className="flex gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>{limitMessage(limit, t)}</span>
        </li>
      ))}
    </ul>
  );
}
