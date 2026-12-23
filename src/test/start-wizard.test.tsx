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
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const asked = (name: string) => expect(screen.getByRole('heading', { level: 1, name })).toBeInTheDocument();
const PLACE = 'Which district and state is your farm in?';
const BIRD = 'Will you sell eggs, meat, or desi birds?';
const GOALS = 'How many birds are you thinking of?';
const LAND = 'How much land do you have?';

function choosePlace() {
  fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Maharashtra' } });
  fireEvent.change(screen.getByLabelText('District'), { target: { value: 'Pune' } });
}
const PUNE = { ...EMPTY_ANSWERS, state: 'Maharashtra', district: 'Pune' };
/** Opens the page with the place known, on the bird question. */
async function atBird(saved = PUNE) {
  saveStartAnswers(saved);
  renderStart();
  await screen.findByRole('heading', { name: PLACE });
  next();
}

beforeEach(() => window.localStorage.clear());

describe('setup questions', () => {
  it('asks for the place first, then bird → goals → land → result, with progress and Back', async () => {
    renderStart();
    expect(await screen.findByRole('heading', { name: PLACE })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Step 1 of 4' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Leave the setup' })).toHaveAttribute('href', '/dashboard');
    choosePlace();
    asked('And which district?');
    next();
    asked(BIRD);
    expect(screen.getByTestId('guide-line')).toHaveTextContent('Pune. Good. Will you sell');
    // A tap is the answer: no Next needed.
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    tap(/^Meat/);
    asked(GOALS);
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '1000' } });
    next();
    asked(LAND);
    back();
    expect(screen.getByLabelText('Birds')).toHaveValue('1000');
    next();
    expect(screen.getByRole('progressbar', { name: 'Step 4 of 4' })).toBeInTheDocument();
    tap('See my farm');
    expect(await screen.findByText('result page')).toBeInTheDocument();
    expect(loadStartAnswers()).toMatchObject({ goal: 'meat', birds: '1000', state: 'Maharashtra', district: 'Pune' });
  });

  it('asks cages or floor only for eggs, and Back goes to the bird', async () => {
    await atBird();
    expect(screen.queryByRole('button', { name: 'In cages' })).toBeNull();
    tap(/^Eggs/);
    asked('Will the hens live in cages, or on the floor?');
    back();
    asked(BIRD);
    tap(/^Eggs/);
    tap('On the floor');
    asked(GOALS);
    expect(loadStartAnswers()).toMatchObject({ goal: 'eggs', layerHousing: 'floor' });
  });

  it('asks about a loan only when money is given, with no default', async () => {
    await atBird();
    tap(/^Meat/);
    tap('₹5 L');
    expect(screen.getByLabelText('Money to invest (₹)')).toHaveValue('500000');
    next();
    asked('Will you take a loan from a bank?');
    expect(screen.getByRole('progressbar', { name: 'Step 4 of 5' })).toBeInTheDocument();
    for (const name of ['Yes', 'No', 'Not sure']) expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    tap('Not sure');
    asked(LAND);
    expect(loadStartAnswers()?.loan).toBe('unsure');
  });

  it('shows a field message for a bad number and stays on the screen', async () => {
    await atBird();
    tap(/^Meat/);
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '-5' } });
    expect(screen.getByText('Enter a number above zero.')).toBeInTheDocument();
    next();
    asked(GOALS);
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '12.5' } });
    expect(screen.getByText('Enter a whole number of birds.')).toBeInTheDocument();
  });

  it('"Not sure, show me examples" clears the three fields and moves on', async () => {
    await atBird();
    tap(/^Meat/);
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Money to invest (₹)'), { target: { value: '500000' } });
    tap('Not sure, show me examples');
    asked(LAND);
    expect(loadStartAnswers()).toMatchObject({ birds: '', budget: '', income: '' });
  });

  it('resets the district when the state changes, and does not go on without one', async () => {
    renderStart();
    await screen.findByRole('heading', { name: PLACE });
    choosePlace();
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Punjab' } });
    expect(screen.getByLabelText('District')).toHaveValue('');
    next();
    expect(screen.getByText('Choose one to go on.')).toBeInTheDocument();
  });

  it('offers land in hectares and square feet, checks the figure, and Skip goes straight to the result', async () => {
    await atBird({ ...PUNE, goal: 'meat' });
    // Answered before, so Next is there too.
    next();
    next();
    tap('Hectares');
    fireEvent.change(screen.getByRole('textbox', { name: 'Hectares' }), { target: { value: '0' } });
    tap('See my farm');
    expect(screen.getByText('Enter a number above zero.')).toBeInTheDocument();
    tap('Square feet');
    expect(screen.getByRole('textbox', { name: 'Square feet (sq ft)' })).toBeInTheDocument();
    tap("Skip, I don't know yet");
    expect(await screen.findByText('result page')).toBeInTheDocument();
    expect(loadStartAnswers()?.landSkipped).toBe(true);
  });

  it('picks up saved answers after a reload, and the board leads back to one', async () => {
    await atBird({ ...PUNE, goal: 'desi', birds: '300' });
    expect(screen.getByRole('button', { name: 'Desi birds' })).toHaveAttribute('aria-pressed', 'true');
    next();
    expect(screen.getByLabelText('Birds')).toHaveValue('300');
    tap('Place: Pune, Maharashtra. Change');
    asked(PLACE);
  });
});
