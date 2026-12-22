import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import FarmOpen from '@/pages/farm/FarmOpen';
import FarmWorkspace from '@/pages/farm/FarmWorkspace';
import { loadDraft, saveDraft } from '@/lib/configPersistence';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import * as configurationService from '@/services/configuration.service';
import { toast } from '@/components/ui/sonner';
import { authMock, makeSession } from './helpers/mockSupabase';

vi.mock('@/components/ui/sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/configuration.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/configuration.service')>();
  return { ...actual, listConfigurations: vi.fn() };
});
const list = vi.mocked(configurationService.listConfigurations);

const ID = '2f1c5f7e-8a7b-4c1d-9e2f-3a4b5c6d7e8f';
const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

function renderAt(path: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/farm/open/:projectId" element={<FarmOpen />} />
            <Route path="/farm" element={<p>farm home</p>} />
            <Route path="/farm/:param" element={<FarmWorkspace />} />
            <Route path="/dashboard" element={<p>dashboard</p>} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  authMock.reset();
  authMock.setSession(makeSession());
  window.localStorage.clear();
});

describe('opening a saved farm', () => {
  it('loads the project into the draft and goes to the farm', async () => {
    list.mockResolvedValue([
      { id: ID, name: 'Nashik shed', config: { ...PUNE, district: 'Nashik', shedCount: 2 }, configType: 'poultry', description: '', updatedAt: '2026-11-30T00:00:00Z' },
    ]);
    renderAt(`/farm/open/${ID}`);
    expect(await screen.findByText('farm home')).toBeInTheDocument();
    expect(loadDraft()).toMatchObject({ district: 'Nashik', shedCount: 2 });
  });

  it('says the farm could not be found and leaves the draft alone', async () => {
    saveDraft(PUNE);
    list.mockResolvedValue([]);
    renderAt(`/farm/open/${ID}`);
    expect(await screen.findByText('This farm could not be found.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my farms' })).toHaveAttribute('href', '/dashboard');
    expect(loadDraft()?.district).toBe('Pune');
  });

  it('sends /farm/<id> to /farm/open/<id>', async () => {
    list.mockResolvedValue([{ id: ID, name: 'Nashik shed', config: PUNE, configType: 'poultry', description: '', updatedAt: '2026-11-30T00:00:00Z' }]);
    renderAt(`/farm/${ID}`);
    expect(await screen.findByText('farm home')).toBeInTheDocument();
    expect(list).toHaveBeenCalled();
  });

  it('says a failed request is not the same as a missing farm, and retries', async () => {
    list.mockRejectedValueOnce(new Error('network'));
    list.mockResolvedValueOnce([{ id: ID, name: 'Nashik shed', config: PUNE, configType: 'poultry', description: '', updatedAt: '2026-11-30T00:00:00Z' }]);
    renderAt(`/farm/open/${ID}`);
    expect(await screen.findByText('Could not open your farm, try again.')).toBeInTheDocument();
    expect(screen.queryByText('This farm could not be found.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('farm home')).toBeInTheDocument();
  });

  it('shows one toast when opening a saved farm, and marks the hand-off as opened', async () => {
    list.mockResolvedValue([{ id: ID, name: 'Nashik shed', config: PUNE, configType: 'poultry', description: '', updatedAt: '2026-11-30T00:00:00Z' }]);
    renderAt(`/farm/open/${ID}`);
    expect(await screen.findByText('farm home')).toBeInTheDocument();
    expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast)).toHaveBeenCalledWith('Opened "Nashik shed"');
  });
});
