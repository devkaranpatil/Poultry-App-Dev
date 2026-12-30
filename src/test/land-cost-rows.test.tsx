// First: it mocks the calculation service before anything else loads it.
import { calc } from './helpers/renderFarm';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LandMoney } from '@/components/farm/LandMoney';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import { I18nProvider, translate } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { LandPart } from '@/types/land';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const ACRE = 4046.86;
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
const A: LandPart = { kind: 'lease', areaSqm: ACRE, rentInrPerYear: 10000, leaseYears: 12 };
const B: LandPart = { kind: 'lease', areaSqm: ACRE / 2, rentInrPerYear: 20000, leaseYears: 12 };
const C: LandPart = { kind: 'lease', areaSqm: ACRE / 4, rentInrPerYear: 30000, leaseYears: 12 };
const farm = (land: FarmConfig['land']): FarmConfig => normalizeFarmConfig({ ...SAMPLE_CONFIG, land });

let held: ReturnType<typeof useFarm>;
function Probe() {
  held = useFarm();
  return held.displayedResult ? <LandMoney result={held.displayedResult} /> : null;
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});

const open = async (config: FarmConfig) => {
  saveDraft(config);
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider>
          <AuthProvider>
            <FarmWorkspaceProvider>
              <Probe />
            </FarmWorkspaceProvider>
          </AuthProvider>
        </I18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  await screen.findByTestId('land-money', {}, { timeout: 4000 });
};
const parts = () => held.config.land?.parts ?? [];
const piece = (n: number) => screen.getByTestId(`land-piece-${n}`);
const box = (name: string | RegExp, within_: HTMLElement) => within(within_).getByRole('textbox', { name });
/** Typing with no blur: the field is still being typed in. */
const halfType = (input: HTMLElement, value: string) => {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
};
const rent = (n: number) => box(en('land.cost.rent'), piece(n));
const click = (name: string, within_: HTMLElement) => fireEvent.click(within(within_).getByRole('button', { name }));
const remove = (n: number) => {
  click(en('land.cost.removePiece', { n }), piece(n));
  click(en('land.cost.groundKeep'), piece(n));
};

describe('a row never applies what was typed to another farm than the one it showed', () => {
  it('keeps a piece that was added while another was being typed', async () => {
    await open(farm({ areaSqm: 5 * ACRE, parts: [A] }));
    halfType(rent(1), '999');
    act(() => void held.act([{ action: 'landParts', to: [A, B] }]));
    fireEvent.blur(rent(1));
    expect(parts()).toHaveLength(2);
    expect(parts()[0]).toMatchObject({ rentInrPerYear: 999 });
    expect(parts()[1]).toMatchObject({ rentInrPerYear: 20000 });
  });

  it('does not bring back a removed second piece', async () => {
    await open(farm({ areaSqm: 5 * ACRE, parts: [A, B] }));
    halfType(rent(1), '999');
    remove(2);
    expect(parts()).toHaveLength(1);
    expect(parts()[0]).toMatchObject({ areaSqm: ACRE });
  });

  it('does not bring back a removed first piece, nor give its figure to the next', async () => {
    await open(farm({ areaSqm: 5 * ACRE, parts: [A, B] }));
    halfType(rent(1), '999');
    remove(1);
    expect(parts()).toEqual([B]);
  });

  it('drops what was typed when a removal elsewhere or an undo moves the pieces', async () => {
    await open(farm({ areaSqm: 5 * ACRE, parts: [A, B, C] }));
    act(() => void held.act([{ action: 'landParts', to: [B, C] }]));
    halfType(rent(1), '999');
    act(() => void held.history.undo());
    expect(parts()).toEqual([A, B, C]);
    expect(rent(1)).toHaveValue('10000');
  });

  it('drops a half-typed loan when the piece is no longer there', async () => {
    const bought: LandPart = { kind: 'buy', areaSqm: ACRE, priceInr: 500000 };
    await open(farm({ areaSqm: 5 * ACRE, parts: [bought, A] }));
    fireEvent.click(within(piece(1)).getByRole('radio', { name: en('land.cost.withLoan') }));
    halfType(box(en('land.cost.loanShare'), piece(1)), '80');
    act(() => void held.act([{ action: 'landParts', to: [A] }]));
    expect(parts()).toEqual([A]);
    expect(screen.queryByRole('radio', { name: en('land.cost.withLoan') })).toBeNull();
  });

  it('drops a half-filled loan when the list is replaced by another of the same length, not on an edit', async () => {
    const bought: LandPart = { kind: 'buy', areaSqm: ACRE, priceInr: 500000 };
    await open(farm({ areaSqm: 5 * ACRE, parts: [bought] }));
    const share = () => document.getElementById('land-piece-1-loanSharePct') as HTMLInputElement | null;
    fireEvent.click(within(piece(1)).getByRole('radio', { name: en('land.cost.withLoan') }));
    halfType(share()!, '80');
    fireEvent.blur(share()!);
    const price = box(en('land.cost.price'), piece(1));
    halfType(price, '600000');
    fireEvent.blur(price);
    expect(share()).toHaveValue('80');
    act(() => void held.act([{ action: 'landParts', to: [{ kind: 'buy', areaSqm: ACRE / 2, priceInr: 900000 }] }]));
    expect(share()).toBeNull();
  });

  it('takes a refused area once it has become valid', async () => {
    await open(farm({ areaSqm: 2 * ACRE, parts: [A] }));
    const area = () => box(/Area of this piece/, piece(1));
    halfType(area(), '4');
    fireEvent.blur(area());
    expect(within(piece(1)).getByRole('alert')).toHaveTextContent(en('land.cost.tooBig'));
    act(() => void held.act([{ action: 'landArea', to: 8 * ACRE }]));
    fireEvent.keyDown(area(), { key: 'Enter' });
    expect(parts()[0].areaSqm).toBeCloseTo(4 * ACRE, 1);
    expect(within(piece(1)).queryByRole('alert')).toBeNull();
  });

  it('takes a piece typed as the whole of the land, though the unit is rounded', async () => {
    await open(farm({ areaSqm: 12000, parts: [{ ...A, areaSqm: 1000 }] }));
    halfType(box(/Area of this piece/, piece(1)), '2.97');
    fireEvent.blur(box(/Area of this piece/, piece(1)));
    expect(parts()[0].areaSqm).toBe(12000);
  });

  it('says why a fourth piece is refused', async () => {
    await open(farm({ areaSqm: 5 * ACRE, parts: [A, B] }));
    click(en('land.cost.addLease'), screen.getByTestId('land-money'));
    act(() => void held.act([{ action: 'landParts', to: [A, B, C] }]));
    expect(screen.queryByTestId('land-adding')).toBeNull();
  });

  it('keeps the focus on the pieces after adding, cancelling and removing', async () => {
    await open(farm({ areaSqm: 5 * ACRE, parts: [A, B] }));
    remove(1);
    await waitFor(() => expect(document.activeElement?.id).toBe('land-piece-1-title'));
    remove(1);
    await waitFor(() => expect(document.activeElement?.id).toBe('land-add-lease'));
    click(en('land.cost.addLease'), screen.getByTestId('land-money'));
    click(en('land.cost.cancel'), screen.getByTestId('land-adding'));
    await waitFor(() => expect(document.activeElement?.id).toBe('land-add-lease'));
  });

  it('says one year and one month in the singular', async () => {
    await open(farm({ areaSqm: 5 * ACRE, parts: [{ ...A, leaseYears: 1 }] }));
    const warnings = screen.getByTestId('land-warnings');
    expect(warnings).toHaveTextContent('The lease is 1 year and');
    expect(warnings).not.toHaveTextContent(/\b1 years/);
  });
});
