import { useState } from 'react';
import { Check, Download, FileSpreadsheet, FileText, Landmark, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/components/ui/sonner';
import { useI18n } from '@/context/I18nContext';
import type { AiAssistant } from '@/hooks/useAiAssistant';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import type { LoanTerms } from '@/lib/loan';
import { captureModelSnapshot } from '@/lib/modelSnapshot';
import { buildReportData } from '@/lib/export/reportData';
import type { CalculationResult, FarmConfig } from '@/types/farm';

interface ExportPanelProps {
  config: FarmConfig;
  result: CalculationResult | null;
  assumptions: PoultryAssumptions;
  loanTerms?: LoanTerms;
  /** Siting rules the farmer confirmed; the report warns about the rest. */
  sitingTicks?: Record<string, boolean>;
  ai?: AiAssistant;
  /** Whether the AI summary goes in. Pass both to share the setting with the summary step; otherwise the panel keeps its own. */
  includeAdvisor?: boolean;
  onIncludeAdvisorChange?: (next: boolean) => void;
  /** The figures are on their way: show the full panel with its buttons disabled, so nothing jumps when they land. */
  pending?: boolean;
}

type Format = 'pdf' | 'xlsx';

export function ExportPanel({ config, result, assumptions, loanTerms, sitingTicks, ai, includeAdvisor: includeAdvisorProp, onIncludeAdvisorChange, pending = false }: ExportPanelProps) {
  const { t, language } = useI18n();
  const [busy, setBusy] = useState<Format | null>(null);
  const [includeSnapshot, setIncludeSnapshot] = useState(true);
  const [ownIncludeAdvisor, setOwnIncludeAdvisor] = useState(true);
  const includeAdvisor = includeAdvisorProp ?? ownIncludeAdvisor;
  const setIncludeAdvisor = onIncludeAdvisorChange ?? setOwnIncludeAdvisor;

  const hasAdvisor = Boolean(ai?.advisor && !ai.advisorStale);
  const english = language === 'en';

  const run = async (format: Format) => {
    if (!result) return;
    setBusy(format);
    try {
      const data = buildReportData({
        config,
        result,
        assumptions,
        loanTerms,
        sitingTicks,
        advisor: includeAdvisor && hasAdvisor ? ai?.advisor : null,
        snapshot: format === 'pdf' && includeSnapshot ? captureModelSnapshot() : null,
      });
      if (format === 'pdf') {
        const { exportPdfReport } = await import('@/lib/export/pdfReport');
        await exportPdfReport(data);
      } else {
        const { exportExcelReport } = await import('@/lib/export/excelReport');
        await exportExcelReport(data);
      }
      toast.success(t(format === 'pdf' ? 'export.pdfDone' : 'export.xlsxDone'));
    } catch (error) {
      console.error('Export failed:', error);
      toast.error(t('export.failed'));
    } finally {
      setBusy(null);
    }
  };

  /** The one page a bank officer reads first, in the app's language, printed by the browser like the report. */
  const printBankSummary = async () => {
    if (!result) return;
    try {
      const data = buildReportData({ config, result, assumptions, loanTerms, sitingTicks, translate: t });
      const { printReport, renderBankSummaryHtml } = await import('@/lib/export/printReport');
      printReport(renderBankSummaryHtml(data, { t, locale: language }));
    } catch (error) {
      console.error('Print failed:', error);
      toast.error(t('export.failed'));
    }
  };

  /** The report in the app's language, printed by the browser (which lays out Hindi and Marathi correctly). */
  const printInLanguage = async () => {
    if (!result) return;
    try {
      const data = buildReportData({
        config,
        result,
        assumptions,
        loanTerms,
        sitingTicks,
        advisor: includeAdvisor && hasAdvisor ? ai?.advisor : null,
        translate: t,
      });
      const { printReport, renderReportHtml } = await import('@/lib/export/printReport');
      printReport(renderReportHtml(data, { t, locale: language }));
    } catch (error) {
      console.error('Print failed:', error);
      toast.error(t('export.failed'));
    }
  };

  if (!result && !pending) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{t('export.needResult')}</p>;
  }
  // No figures yet: every action waits (each handler also returns early without a result).
  const waiting = !result;

  const option = (id: string, checked: boolean, onChange: (value: boolean) => void, label: string, hint?: string, disabled?: boolean) => (
    <label htmlFor={id} className={`flex items-start gap-3 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <Checkbox id={id} checked={checked && !disabled} disabled={disabled} onCheckedChange={(value) => onChange(value === true)} className="mt-0.5" />
      <span>
        <span className="block text-sm text-foreground">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );

  const formats: Array<{ format: Format; icon: typeof FileText; title: string; desc: string; points: string[] }> = [
    {
      format: 'pdf',
      icon: FileText,
      title: t('export.pdfTitle'),
      desc: t('export.pdfDesc'),
      points: [t('export.pdfPoint1'), t('export.pdfPoint2'), t('export.pdfPoint3')],
    },
    {
      format: 'xlsx',
      icon: FileSpreadsheet,
      title: t('export.xlsxTitle'),
      desc: t('export.xlsxDesc'),
      points: [t('export.xlsxPoint1'), t('export.xlsxPoint2'), t('export.xlsxPoint3')],
    },
  ];

  return (
    <div className="space-y-4">
      {formats.map(({ format, icon: Icon, title, desc, points }) => (
        <div key={format} className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">{title}</p>
              <p className="text-xs text-muted-foreground">{desc}</p>
            </div>
          </div>
          <ul className="mt-3 space-y-1">
            {points.map((point) => (
              <li key={point} className="flex gap-2 text-xs text-muted-foreground">
                <Check className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
                {point}
              </li>
            ))}
          </ul>
          {format === 'pdf' && !english ? (
            // jsPDF cannot shape Devanagari, so in Hindi and Marathi the PDF comes from the browser's own "Save as
            // PDF" on the report in this language (item 15 of docs/next-steps.md); the English file stays below it.
            <>
              <Button className="mt-4 w-full" onClick={() => void printInLanguage()} disabled={busy !== null || waiting}>
                <Download className="mr-2 h-4 w-4" />
                {t('export.downloadPdf')}
              </Button>
              <p className="mt-1.5 text-label-12 leading-snug text-muted-foreground">{t('report.print.printHint')}</p>
              <Button variant="outline" className="mt-2 w-full" onClick={() => void run('pdf')} disabled={busy !== null || waiting}>
                {busy === 'pdf' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                {busy === 'pdf' ? t('export.preparing') : t('export.downloadPdfEnglish')}
              </Button>
            </>
          ) : (
            <Button className="mt-4 w-full" onClick={() => void run(format)} disabled={busy !== null || waiting}>
              {busy === format ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              {busy === format ? t('export.preparing') : t(format === 'pdf' ? 'export.downloadPdf' : 'export.downloadXlsx')}
            </Button>
          )}
          {format === 'pdf' && english ? (
            <>
              <Button variant="outline" className="mt-2 w-full" onClick={() => void printInLanguage()} disabled={busy !== null || waiting}>
                <Printer className="mr-2 h-4 w-4" />
                {t('report.print.print')}
              </Button>
              <p className="mt-1.5 text-label-12 leading-snug text-muted-foreground">{t('report.print.printHint')}</p>
            </>
          ) : null}
        </div>
      ))}

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Landmark className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">{t('bank.button')}</p>
            <p className="text-xs text-muted-foreground">{t('bank.buttonHint')}</p>
          </div>
        </div>
        <Button variant="outline" className="mt-4 w-full" onClick={() => void printBankSummary()} disabled={busy !== null || waiting}>
          <Printer className="mr-2 h-4 w-4" />
          {t('bank.button')}
        </Button>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-background p-4">
        <p className="eyebrow">{t('export.include')}</p>
        {option('export-snapshot', includeSnapshot, setIncludeSnapshot, t('export.optSnapshot'), t('export.optSnapshotHint'))}
        {option(
          'export-advisor',
          includeAdvisor,
          setIncludeAdvisor,
          t('export.optAdvisor'),
          hasAdvisor ? undefined : t('export.optAdvisorHint'),
          !hasAdvisor
        )}
      </div>
      <p className="text-label-12 leading-snug text-muted-foreground">{t('export.languageNote')}</p>
    </div>
  );
}
