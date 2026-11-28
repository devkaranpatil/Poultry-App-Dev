import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import type { AdminOverview } from '@/services/admin.service';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ token: 'tok', user: null, logout: vi.fn() }) }));
vi.mock('@/components/TopRightMenu', () => ({ TopRightMenu: () => null }));

const getAdminOverview = vi.fn();
const reviewAnswer = vi.fn();
vi.mock('@/services/admin.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/admin.service')>();
  return { ...actual, getAdminOverview: (...a: unknown[]) => getAdminOverview(...a), reviewAnswer: (...a: unknown[]) => reviewAnswer(...a) };
});

import AdminPage from '@/pages/AdminPage';
import { AdminError } from '@/services/admin.service';

const overview: AdminOverview = {
  users: { total: 5, recent: [{ name: 'Asha', email: 'asha@example.test', emailVerified: true, createdAt: '2026-11-28T10:00:00Z', lastLoginAt: null }] },
  farms: { total: 3 },
  ai: { questionsByDay: [{ day: '2026-11-28', questions: 4 }], hostedCallsByMonth: [{ month: '2026-11', calls: 12 }] },
  cache: { answers: 6, hits: 2, hitRate: 0.25, byProvider: [{ provider: 'primary', answers: 6, hits: 2 }] },
  topQuestions: [{ question: 'Space per bird?', locale: 'en', state: '', birdType: '', asked: 7, lastAskedAt: null }],
  review: [{ id: 'r-1', question: 'Bad one?', answer: 'Wrong.', language: 'English', provider: 'nvidia', model: null, flaggedAt: '2026-11-28T11:00:00Z' }],
  feedback: {
    total: 1,
    recent: [{ id: 'f-1', kind: 'idea', message: 'Please add quail.', page: '/support', email: 'visitor@example.test', createdAt: '2026-11-28T12:00:00Z' }],
  },
};

function renderPage() {
  window.localStorage.setItem('farm.locale', 'en');
  render(
    <MemoryRouter>
      <I18nProvider>
        <AdminPage />
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => vi.clearAllMocks());

describe('Admin page', () => {
  it('tells a non-admin the page is not for them', async () => {
    getAdminOverview.mockRejectedValue(new AdminError('forbidden', 403));
    renderPage();
    expect(await screen.findByText("This page is for the app's administrators.")).toBeInTheDocument();
  });

  it('shows the overview and removes a discarded answer from the review list', async () => {
    getAdminOverview.mockResolvedValue(overview);
    reviewAnswer.mockResolvedValue(undefined);
    renderPage();
    expect(await screen.findByText('25%')).toBeInTheDocument();
    expect(screen.getByText('Space per bird?')).toBeInTheDocument();
    expect(screen.getByText('Marked not helpful (1)')).toBeInTheDocument();
    expect(screen.getByText('Feedback (1)')).toBeInTheDocument();
    expect(screen.getByText('Please add quail.')).toBeInTheDocument();
    expect(screen.getByText(/Idea · visitor@example.test · \/support/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Discard/ }));
    await waitFor(() => expect(screen.getByText('Marked not helpful (0)')).toBeInTheDocument());
    expect(reviewAnswer).toHaveBeenCalledWith('tok', 'r-1', 'discard');
  });
});
