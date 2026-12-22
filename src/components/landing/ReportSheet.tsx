import { Logo } from '@/components/brand/Logo';
import { useI18n } from '@/context/I18nContext';

/** The headings of the real printed report (src/lib/export/printReport.ts), in its order. The bars are not figures. */
const HEADINGS = ['shed', 'capitalCost', 'returns', 'loan', 'siting', 'biosecurity'];

export function ReportSheet() {
  const { t } = useI18n();
  return (
    <div className="w-full max-w-[17rem] rounded-md bg-white p-5 text-[hsl(160_22%_9%)] shadow-elevated" data-testid="report-sheet">
      <div className="border-b border-[#cfe0d5] pb-3 [&_*]:!text-[#1d5b44]">
        <Logo compact />
      </div>
      <ol className="mt-3 space-y-3">
        {HEADINGS.map((key, index) => (
          <li key={key}>
            <p className="text-label-13 font-bold leading-snug text-[#1d5b44]">{t(`report.print.${key}`)}</p>
            <span aria-hidden="true" className="mt-1.5 flex justify-between gap-6">
              <span className="h-1.5 rounded-full bg-[#dfe8e2]" style={{ width: `${46 + ((index * 17) % 30)}%` }} />
              <span className="h-1.5 w-8 rounded-full bg-[#ecd08a]" />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
