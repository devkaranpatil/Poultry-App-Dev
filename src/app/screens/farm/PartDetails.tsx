import { HeatStressCard, SitingChecklist } from '@/components/farm/ReferenceCards';
import { SectionFigures } from '@/components/farm/sections/SectionPage';
import { shortSentence } from '@/components/farm/sections/sectionContent';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { sectionForPart, type FarmPart } from '@/lib/farmParts';
import { ownMoneyAfterLoan } from '@/lib/loan';
import { calcToFacts } from '@/lib/planConfig';

/** What a part needs and costs, how to do it and where that comes from: one sentence, the rest behind "Show details". */
export function PartDetails({ part }: { part: FarmPart }) {
  const { t } = useI18n();
  const farm = useFarm();
  const result = farm.isVisualizerReady && !farm.calculationError ? farm.displayedResult : null;
  if (!result) return null;
  const facts = calcToFacts(farm.config, result, farm.financials ? ownMoneyAfterLoan(farm.financials, farm.loanTerms) : undefined);
  const sectionId = sectionForPart(part);
  const section = facts.sections.find((each) => each.id === sectionId);
  if (!section) return null;
  const extra =
    sectionId === 'sheds' ? (
      <SitingChecklist rules={result.siting} ticked={farm.sitingTicks} onTickedChange={farm.setSitingTicks} />
    ) : sectionId === 'climate' && result.climate.heatStress ? (
      <HeatStressCard heatStress={result.climate.heatStress} />
    ) : null;
  return (
    <>
      <p className="text-copy-17">{shortSentence(section, facts, t)}</p>
      <details className="group">
        <summary className="min-h-12 cursor-pointer content-center text-copy-17 font-semibold text-primary">{t('farm.part.details')}</summary>
        <div className="space-y-4 pt-2">
          <SectionFigures plan={facts} section={section} sectionId={sectionId} extra={extra} unfolded />
        </div>
      </details>
    </>
  );
}
