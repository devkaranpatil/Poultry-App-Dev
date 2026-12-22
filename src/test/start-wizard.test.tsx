import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import Start from '@/pages/Start';
import { EMPTY_ANSWERS, loadStartAnswers, saveStartAnswers } from '@/lib/startAnswers';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);

function renderStart() {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={['/start']}>
      <QueryClientProvider client={new QueryClient()}><I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start" element={<Start />} />
            <Route path="/start/result" element={<p>result page</p>} />
          </Routes>
        </AuthProvider>
      </I18nProvider></QueryClientProvider>
    </MemoryRouter>
  );
}

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));

function choosePlace() {
  fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Maharashtra' } });
  fireEvent.change(screen.getByLabelText('District'), { target: { value: 'Pune' } });
}

beforeEach(() => window.localStorage.clear());

describe('setup questions', () => {
  it('goes bird → goals → place → land → result, with a progress bar and Back', async () => {
    renderStart();
    expect(await screen.findByRole('heading', { name: 'What do you want to raise?' })).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Meat/ }));
    next();
    expect(screen.getByRole('heading', { name: 'Tell us what you know' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '1000' } });
    next();
    expect(screen.getByRole('heading', { name: 'Where is your farm?' })).toBeInTheDocument();
    back();
    expect(screen.getByLabelText('Birds')).toHaveValue('1000');
    next();
    choosePlace();
    next();
    expect(screen.getByRole('heading', { name: 'How much land do you have?' })).toBeInTheDocument();
    expect(screen.getByText('Step 4 of 4')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See my farm' }));
    expect(await screen.findByText('result page')).toBeInTheDocument();
    expect(loadStartAnswers()).toMatchObject({ goal: 'meat', birds: '1000', state: 'Maharashtra', district: 'Pune' });
  });

  it('does not move on without a choice, and asks cages or floor only for eggs', async () => {
    renderStart();
    await screen.findByRole('heading', { name: 'What do you want to raise?' });
    next();
    expect(screen.getByText('Choose one to go on.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'How will the hens be kept?' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Eggs/ }));
    expect(screen.getByRole('radiogroup', { name: 'How will the hens be kept?' })).toBeInTheDocument();
    next();
    expect(screen.getByRole('heading', { name: 'What do you want to raise?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'On the floor' }));
    next();
    expect(screen.getByRole('heading', { name: 'Tell us what you know' })).toBeInTheDocument();
  });

  it('asks about a loan only when money is given, with no default', async () => {
    renderStart();
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    next();
    fireEvent.click(screen.getByRole('button', { name: '₹5 L' }));
    expect(screen.getByLabelText('Money to invest (₹)')).toHaveValue('500000');
    next();
    expect(screen.getByRole('heading', { name: 'Will you take a bank loan?' })).toBeInTheDocument();
    expect(screen.getByText('Step 3 of 5')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Yes' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'No' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Not sure/ })).not.toBeChecked();
    next();
    expect(screen.getByText('Choose one to go on.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Not sure/ }));
    next();
    expect(screen.getByRole('heading', { name: 'Where is your farm?' })).toBeInTheDocument();
  });

  it('shows a field message for a bad number and stays on the screen', async () => {
    renderStart();
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    next();
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '-5' } });
    expect(screen.getByText('Enter a number above zero.')).toBeInTheDocument();
    next();
    expect(screen.getByRole('heading', { name: 'Tell us what you know' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '12.5' } });
    expect(screen.getByText('Enter a whole number of birds.')).toBeInTheDocument();
  });

  it('"Not sure, show me examples" clears the three fields and moves on', async () => {
    renderStart();
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    next();
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Not sure, show me examples' }));
    expect(screen.getByRole('heading', { name: 'Where is your farm?' })).toBeInTheDocument();
    expect(loadStartAnswers()).toMatchObject({ birds: '', budget: '', income: '' });
  });

  it('resets the district when the state changes', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat' });
    renderStart();
    await screen.findByRole('heading', { name: 'What do you want to raise?' });
    next();
    next();
    choosePlace();
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Punjab' } });
    expect(screen.getByLabelText('District')).toHaveValue('');
    next();
    expect(screen.getByText('Choose one to go on.')).toBeInTheDocument();
  });

  it('offers land in hectares and square feet, checks the figure, and Skip goes straight to the result', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune' });
    renderStart();
    await screen.findByRole('heading', { name: 'What do you want to raise?' });
    next();
    next();
    next();
    expect(screen.queryByRole('radio', { name: 'Length × width' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Hectares' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Hectares' }), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'See my farm' }));
    expect(screen.getByText('Enter a number above zero.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Square feet' }));
    expect(screen.getByRole('textbox', { name: 'Square feet (sq ft)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Skip, I don't know yet" }));
    expect(await screen.findByText('result page')).toBeInTheDocument();
    expect(loadStartAnswers()?.landSkipped).toBe(true);
  });

  it('picks up saved answers after a reload', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'desi', birds: '300' });
    renderStart();
    expect(await screen.findByRole('radio', { name: /Desi birds/ })).toBeChecked();
    next();
    expect(screen.getByLabelText('Birds')).toHaveValue('300');
  });
});
