import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider } from '@/context/FarmWorkspaceContext';
import { I18nProvider } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { QuickSteps } from '@/pages/farm/QuickSteps';
import * as calculationService from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import { sampleResult } from './helpers/poultryResult';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});

const show = (length: number) => {
  saveDraft(normalizeFarmConfig({ ...DEFAULT_CONFIG, length, state: 'Maharashtra', district: 'Pune' }));
  render(
    <MemoryRouter>
      <I18nProvider>
        <AuthProvider>
          <FarmWorkspaceProvider>
            <QuickSteps />
          </FarmWorkspaceProvider>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
  const box = within(screen.getByTestId('quick-length'));
  const [less, more] = box.getAllByRole('button');
  return { box, less, more, birds: within(screen.getByTestId('quick-birds')) };
};

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  vi.mocked(calculationService.calculateFarm).mockResolvedValue(sampleResult());
});

describe('QuickSteps', () => {
  it('steps the length and the birds', () => {
    const { box, more, birds } = show(14);
    fireEvent.click(more);
    expect(box.getByText('15 m')).toBeInTheDocument();
    expect(birds.getByText('1,130')).toBeInTheDocument();
    fireEvent.click(birds.getAllByRole('button')[0]);
    expect(birds.getByText('1,092')).toBeInTheDocument();
    expect(box.getByText('14.5 m')).toBeInTheDocument();
  });

  it('stops at the longest shed instead of ignoring the last tap', () => {
    const { box, more } = show(149.5);
    fireEvent.click(more);
    expect(box.getByText('150 m')).toBeInTheDocument();
    expect(more).toBeDisabled();
  });
});
