import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authMock, makeSession } from './helpers/mockSupabase';
import { AccountButtons } from '@/app/shell/AccountButtons';
import { PlanButtons } from '@/app/shell/PlanButtons';
import { FarmDetailsDialog } from '@/components/farm/FarmDetailsDialog';
import { AuthProvider } from '@/context/AuthContext';
import { I18nProvider } from '@/context/I18nContext';
import { listConfigurations, updateConfigurationDetails, type SavedConfiguration } from '@/services/configuration.service';
import { DEFAULT_CONFIG } from '@/types/farm';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/configuration.service', () => ({ listConfigurations: vi.fn(), updateConfigurationDetails: vi.fn() }));
const list = vi.mocked(listConfigurations);
const update = vi.mocked(updateConfigurationDetails);

const farm = (id: string): SavedConfiguration => ({ id, name: `Farm ${id}`, configType: 'poultry', config: DEFAULT_CONFIG, description: '', updatedAt: '2026-12-01T00:00:00Z' });

function show(ui: React.ReactElement) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider>
          <AuthProvider>{ui}</AuthProvider>
        </I18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  authMock.reset();
  window.localStorage.clear();
});

describe('the main step on the home page', () => {
  it('is to plan a farm for a visitor, and asks the server for nothing', () => {
    show(<PlanButtons startPath="/start" demoPath="/demo" />);
    expect(screen.getByRole('link', { name: 'Plan my farm' })).toHaveAttribute('href', '/start');
    expect(list).not.toHaveBeenCalled();
  });

  it('opens the one farm a farmer has, and offers a new one', async () => {
    authMock.setSession(makeSession());
    list.mockResolvedValue([farm('a')]);
    show(<PlanButtons startPath="/start" />);
    expect(await screen.findByRole('link', { name: 'View my farm' })).toHaveAttribute('href', '/farm/open/a');
    expect(screen.getByRole('link', { name: 'Plan a new farm' })).toHaveAttribute('href', '/start');
  });

  it('leads to the dashboard when there are several', async () => {
    authMock.setSession(makeSession());
    list.mockResolvedValue([farm('a'), farm('b')]);
    show(<PlanButtons startPath="/start" />);
    expect(await screen.findByRole('link', { name: 'View my farms' })).toHaveAttribute('href', '/dashboard');
  });

  it('still lets a signed-in farmer plan when the farms cannot load', async () => {
    authMock.setSession(makeSession());
    list.mockRejectedValue(new Error('network'));
    show(<PlanButtons startPath="/start" />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(screen.getByRole('link', { name: 'Plan my farm' })).toBeInTheDocument();
  });
});

it('the header leads a signed-in farmer to the dashboard', async () => {
  authMock.setSession(makeSession());
  show(<AccountButtons />);
  expect(await screen.findByRole('link', { name: /Go to dashboard/ })).toHaveAttribute('href', '/dashboard');
});

describe('farm details', () => {
  it('saves a new name and description, then closes', async () => {
    authMock.setSession(makeSession());
    update.mockResolvedValue(farm('a'));
    const onClose = vi.fn();
    show(<FarmDetailsDialog farm={farm('a')} onClose={onClose} />);
    fireEvent.change(await screen.findByLabelText('Farm name'), { target: { value: 'Canal farm' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'For the second loan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(expect.any(String), 'a', { name: 'Canal farm', description: 'For the second loan' });
  });

  it('stays open and says so when it could not save', async () => {
    authMock.setSession(makeSession());
    update.mockRejectedValue(new Error('taken'));
    const onClose = vi.fn();
    show(<FarmDetailsDialog farm={farm('a')} onClose={onClose} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
    expect(onClose).not.toHaveBeenCalled();
  });
});
