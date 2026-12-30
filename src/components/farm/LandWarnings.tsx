import { TriangleAlert } from 'lucide-react';
import { yearsWords } from '@/app/ui/landYear';
import { useI18n } from '@/context/I18nContext';
import { SourceNote } from '@/app/ui/Marks';
import { LAND_RULES, landWarnings, type LandWarning } from '@/lib/landCost';
import type { CalculationResult } from '@/types/farm';
import type { LandPart } from '@/types/land';

/** What to watch for on leased ground, each rule with where it was read. */
export function LandWarnings({ result, parts, state, shedLoanYears }: { result: CalculationResult; parts: LandPart[]; state: string; shedLoanYears: number | undefined }) {
  const { t } = useI18n();
  const schemes = result.schemes.schemes;
  const warnings = landWarnings({ parts, state, shedLoanYears, schemes });
  if (warnings.length === 0) return null;
  /** The rule's own source, or the scheme's; a scheme says itself whether it is verified. */
  const sourceOf = ({ id, vars }: LandWarning) => {
    if (vars.rule) {
      const rule = LAND_RULES.find((each) => each.id === vars.rule);
      return rule && { id, ...rule.source };
    }
    const scheme = schemes.find((each) => each.id === vars.scheme);
    return scheme && { id, ...scheme.source, verified: scheme.verified };
  };
  return (
    <div data-testid="land-warnings" className="space-y-2">
      <h3 className="flex items-center gap-2 font-display text-xl font-bold">
        <TriangleAlert className="h-5 w-5 text-warning" aria-hidden />
        {t('land.cost.warnTitle')}
      </h3>
      <ul className="space-y-2">
        {warnings.map((warning) => {
          const source = sourceOf(warning);
          const scheme = schemes.find((each) => each.id === warning.vars.scheme)?.name ?? '';
          return (
            <li key={`${warning.id}-${warning.vars.scheme ?? ''}`} className="rounded-xl border border-warning/50 bg-warning/10 p-3">
              <p className="break-words text-copy-16">{t(`land.cost.warn.${warning.id}`, {
                  ...warning.vars,
                  scheme,
                  ...Object.fromEntries(
                    (['leaseYears', 'loanYears', 'askedYears'] as const).filter((key) => key in warning.vars).map((key) => [key, yearsWords(Number(warning.vars[key]), t)])
                  ),
                })}</p>
              {source ? <SourceNote source={source} /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
