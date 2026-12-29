import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workbook } from 'exceljs';
// First of the app's own, because it mocks the service the others use.
import { calc, middle, renderFarm } from './helpers/renderFarm';
import { WithFarm } from './helpers/withFarm';
import { translate, I18nProvider } from '@/context/I18nContext';
import { MemoryRouter } from 'react-router-dom';
import { StepViews, type ResultStepId } from '@/components/workspace/StepViews';
import { applyActions } from '@/lib/farmActions';
import { farmTotals } from '@/lib/farmTotals';
import { farmYard, OTHER_BIRDS_GAP_M } from '@/lib/farmYard';
import { formatINR, formatINRCompact, formatNumber } from '@/lib/format';
import { computeLoanPlan, poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { birdsKept, birdsOnFarm } from '@/lib/shedGroups';
import { buildShareMessage } from '@/lib/shareText';
import { buildReportData } from '@/lib/export/reportData';
import { buildExcelWorkbook } from '@/lib/export/excelReport';
import { buildPdfReport } from '@/lib/export/pdfReport';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const loanTerms = poultryLoanTerms('broiler');
const added = applyActions({ config: SAMPLE_CONFIG, assumptions: defaultPoultryAssumptions('broiler', 'independent', SAMPLE_CONFIG.state), loanTerms }, [{ action: 'addBirds', to: 'layer-cage' }]);
if (!added.ok) throw new Error('refused');
const mixed = added.farm;
const result = sampleResult(mixed.config, mixed.assumptions);
const totals = farmTotals(result);
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  window.localStorage.setItem('farm.assistant.voice', 'off');
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});

describe('another bird on the farm screen', () => {
  const cost = () => screen.getByTestId('money-cost').textContent;

  it('gets a shed from the birds panel, is switched to, and goes away again', async () => {
    renderFarm('/demo/chickens');
    const add = await screen.findByRole('button', { name: /^\+ Layers? .*cage/i });
    await waitFor(() => expect(screen.getByTestId('money-cost')).toBeInTheDocument());
    const [alone, bird] = [cost(), middle.config!.birdType];
    expect(screen.queryByTestId('shed-switch')).toBeNull();
    expect(screen.getByText(/100 feet \(30 m\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /General Guidelines for Biosecurity/ })).toHaveAttribute('href', expect.stringContaining('pib.gov.in'));

    expect(screen.queryByText(/^options\./)).toBeNull();

    fireEvent.click(add);
    expect(birdsKept(middle.config!)).toEqual(['layer-cage', bird]);
    await waitFor(() => expect(cost()).not.toBe(alone));
    const both = cost();
    const sheds = within(screen.getByTestId('shed-switch')).getAllByRole('button').filter((each) => each.hasAttribute('aria-pressed'));
    expect(sheds.map((each) => each.getAttribute('aria-pressed'))).toEqual(['false', 'true']);

    // Looking at the other sheds changes no money and is no step to undo.
    // Houses stand in the order they were added, whichever is open.
    fireEvent.click(sheds[0]);
    expect(middle.config!.birdType).toBe(bird);
    await waitFor(() => expect(cost()).toBe(both));
    fireEvent.click(screen.getByTestId('viewport-undo'));
    expect(birdsKept(middle.config!)).toEqual([bird]);
    await waitFor(() => expect(cost()).toBe(alone));

    fireEvent.click(screen.getByRole('button', { name: /^\+ Layers? .*cage/i }));
    // A bird of another house can be chosen for these sheds too.
    expect(screen.queryByText('Has its own shed on this farm')).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^Remove .*cage/i })));
    expect(birdsKept(middle.config!)).toEqual([bird]);
  });
});

describe('the money pages of a farm with different birds', () => {
  const page = (step: ResultStepId, onOpenHouse = vi.fn()) => {
    const nothing = vi.fn();
    render(
      <MemoryRouter>
        <I18nProvider>
          <WithFarm>
          <StepViews step={step} onNavigate={nothing} config={mixed.config} result={result} isLoading={false} calculationError={null} onRetry={nothing} ready missingItems={[]} assumptions={result.assumptions} onAssumptionsChange={nothing} financials={result.returns} sitingTicks={{}} onSitingTicksChange={nothing} loanTerms={loanTerms} onLoanTermsChange={nothing} onShare={nothing} includeAiSummary onIncludeAiSummaryChange={nothing} onOpenHouse={onOpenHouse} />
          </WithFarm>
        </I18nProvider>
      </MemoryRouter>
    );
    return onOpenHouse;
  };

  it.each(['cost', 'earnings'] as const)('%s shows the whole farm first, and which sheds the rest is about', (step) => {
    const open = page(step);
    const table = within(screen.getByTestId('whole-farm'));
    expect(table.getByText(formatNumber(totals.birds))).toBeInTheDocument();
    expect(table.getByText(formatINRCompact(totals.projectCost))).toBeInTheDocument();
    expect(screen.getByText(/The figures below are for these sheds only/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('shed-switch')).getByRole('button', { pressed: false }));
    expect(open).toHaveBeenCalledWith('h1');
  });

  it('the loan is for all the sheds', () => {
    page('loan');
    const plan = computeLoanPlan(totals.returns.capitalCost, totals.returns.subsidyAmount, totals.returns, loanTerms);
    expect(screen.getByTestId('in-short')).toHaveTextContent(formatINRCompact(plan.loanAmount));
    expect(plan.projectCost).toBeGreaterThan(result.financedCost);
  });

  it('the distances are for all the birds', () => {
    page('site');
    expect(screen.getByTestId('in-short')).toHaveTextContent(formatNumber(totals.birds));
  });
});

describe('what leaves the app', () => {
  const data = buildReportData({ config: mixed.config, result, loanTerms });

  it('the message to share has the farm totals', () => {
    const text = buildShareMessage({ t: en, config: mixed.config, result, url: 'x' });
    expect(text).toContain(totals.birds.toLocaleString('en-IN'));
    expect(text).toContain(formatINR(totals.capitalCost));
    expect(birdsOnFarm(mixed.config)).toBe(totals.birds);
  });

  it('the reports lend on the whole farm and list each kind', () => {
    expect(data.loan.projectCost).toBeCloseTo(totals.financedCost);
    for (const html of [renderReportHtml(data, { t: en, locale: 'en' }), renderBankSummaryHtml(data, { t: en, locale: 'en' })]) {
      for (const name of data.whole!.names) expect(html).toContain(name);
      expect(html).toContain(Math.round(totals.returns.annualProfit).toLocaleString('en-IN').replace('-', ''));
    }
  });

  it('the spreadsheet adds the sheds up by formula and the loan follows them', async () => {
    const book: Workbook = await buildExcelWorkbook(data);
    const sheet = book.getWorksheet('Whole farm')!;
    expect(sheet.getCell('E7').value).toMatchObject({ formula: 'SUM(E5:E6)' });
    expect((sheet.getCell('E7').value as { result: number }).result).toBeCloseTo(totals.financedCost);
    expect(book.getWorksheet('Bank loan')!.getCell('B5').value).toMatchObject({ formula: "'Whole farm'!$E$7" });
    const summary = book.getWorksheet('Summary')!;
    expect(summary.getCell('B10').value).toMatchObject({ formula: 'IF(B9>0,B8/B9,"No payback")' });
    expect((summary.getCell('B9').value as { result: number }).result).toBeCloseTo(totals.returns.annualProfit);
    const single = await buildExcelWorkbook(buildReportData({ config: SAMPLE_CONFIG, result: sampleResult(SAMPLE_CONFIG) }));
    expect(single.getWorksheet('Whole farm')).toBeUndefined();
  });

  it('the PDF is built with the whole farm in it', async () => {
    const pdf = await buildPdfReport(data);
    expect(pdf.output()).toContain('The whole farm');
  });
});

describe('the sheds on the ground', () => {
  it('stand the official distance from another bird’s, and the planner’s gap from their own, by turns left and right', () => {
    const [layers] = mixed.config.others!.map((group) => ({ ...group, birdType: 'layer-cage' as const }));
    const own = { ...layers, id: 'h3', birdType: 'broiler' as const };
    const { placed, width, length } = farmYard({ birdType: 'broiler', length: 10, width: 8, others: [layers, own, { ...layers, id: 'h4', length: 40 }, { ...own, id: 'h5' }] });
    expect(placed[0].x).toBeCloseTo(-(4 + OTHER_BIRDS_GAP_M + layers.width / 2));
    // The open shed's own bird: 10 m is enough.
    expect(placed[1].x).toBeCloseTo(4 + 10 + own.width / 2);
    expect(placed[0].x - placed[2].x).toBeCloseTo(layers.width + 10);
    expect(placed[3].x - placed[1].x).toBeCloseTo(own.width + 10);
    expect(width).toBeCloseTo(2 * Math.max(Math.abs(placed[2].x) + layers.width / 2, placed[3].x + own.width / 2));
    expect(length).toBe(40);
    expect(farmYard({ birdType: 'broiler', length: 10, width: 8 })).toEqual({ placed: [], length: 10, width: 8 });
  });
});
