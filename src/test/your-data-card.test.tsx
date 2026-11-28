import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';

const logout = vi.fn();
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ token: 'tok', logout }) }));

const deleteMyAccount = vi.fn();
const fetchMyData = vi.fn();
const saveFile = vi.fn();
vi.mock('@/services/account.service', () => ({
  deleteMyAccount: (...args: unknown[]) => deleteMyAccount(...args),
  fetchMyData: (...args: unknown[]) => fetchMyData(...args),
  saveFile: (...args: unknown[]) => saveFile(...args),
}));

import { YourDataCard } from '@/components/account/YourDataCard';

function renderCard() {
  window.localStorage.setItem('farm.locale', 'en');
  render(
    <MemoryRouter>
      <I18nProvider>
        <YourDataCard />
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Your data card', () => {
  it('downloads my data and saves it as a file', async () => {
    const file = { name: 'kukkut-my-data.json', blob: new Blob(['{}']) };
    fetchMyData.mockResolvedValue(file);
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Download my data' }));
    await waitFor(() => expect(saveFile).toHaveBeenCalledWith(file));
    expect(fetchMyData).toHaveBeenCalledWith('tok');
  });

  it('only deletes after DELETE is typed, then signs out', async () => {
    deleteMyAccount.mockResolvedValue({ profileDeleted: true, signInDeleted: true });
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const confirm = screen.getByRole('button', { name: 'Delete for good' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'delete' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(logout).toHaveBeenCalled());
    expect(deleteMyAccount).toHaveBeenCalledWith('tok');
  });

  it('keeps the person signed in and explains when the sign-in is shared with another app', async () => {
    deleteMyAccount.mockResolvedValue({ profileDeleted: false, signInDeleted: false });
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
    expect(await screen.findByText(/Your sign-in stays/)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it('shows the error and stays open when the delete fails', async () => {
    deleteMyAccount.mockRejectedValue(new Error('Could not delete the account.'));
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the account.');
    expect(screen.getByRole('button', { name: 'Delete for good' })).toBeInTheDocument();
  });
});
