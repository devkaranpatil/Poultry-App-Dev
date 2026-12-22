import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RefreshCw, RotateCcw, ShieldOff, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Logo } from '@/components/brand/Logo';
import { TopRightMenu } from '@/components/TopRightMenu';
import { useAuth } from '@/context/AuthContext';
import { AdminError, getAdminOverview, reviewAnswer, type AdminOverview } from '@/services/admin.service';
import { APP_NAME } from '@/config/app';

// The owner's page. English only: it is not shown to growers.
const PROVIDER: Record<string, string> = { primary: 'Qwen (hosted)', nvidia: 'NVIDIA Nemotron', local: 'Server model' };
const LANGUAGE: Record<string, string> = { en: 'English', hi: 'Hindi', mr: 'Marathi' };
const KIND: Record<string, string> = { problem: 'Problem', idea: 'Idea', praise: 'Praise', other: 'Other' };
const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '–');

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <Card className="rounded-card p-5">
      <p className="text-label-13 text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold tabular-nums">{value}</p>
      {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
    </Card>
  );
}

function Section({ title, children, empty }: { title: string; children: ReactNode; empty?: boolean }) {
  return (
    <Card className="rounded-card p-5">
      <h2 className="font-display text-xl font-extrabold">{title}</h2>
      <div className="mt-3">{empty ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : children}</div>
    </Card>
  );
}

export default function AdminPage() {
  const { token } = useAuth();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<{ message: string; forbidden: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setData(await getAdminOverview(token));
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Could not load', forbidden: err instanceof AdminError && err.status === 403 });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (id: string, action: 'restore' | 'discard') => {
    if (!token) return;
    setBusyId(id);
    try {
      await reviewAnswer(token, id, action);
      setData((prev) => (prev ? { ...prev, review: prev.review.filter((item) => item.id !== id) } : prev));
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Could not update', forbidden: false });
    } finally {
      setBusyId(null);
    }
  };

  const maxDay = Math.max(1, ...(data?.ai.questionsByDay.map((d) => d.questions) ?? [1]));

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-card shadow-soft">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label={APP_NAME}>
            <Logo compact />
          </Link>
          <TopRightMenu />
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl font-extrabold">Admin</h1>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
        </div>

        {error?.forbidden ? (
          <Card className="rounded-card p-6 text-center">
            <ShieldOff className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-sm text-muted-foreground">This page is for the app's administrators.</p>
          </Card>
        ) : error ? (
          <p className="text-sm text-destructive" role="alert">
            {error.message}
          </p>
        ) : null}

        {loading && !data ? (
          <div className="flex justify-center py-16" role="status" aria-label="Loading">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : null}

        {data ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="People" value={data.users.total} />
              <Stat label="Saved farms" value={data.farms.total} />
              <Stat
                label="Cache hit rate"
                value={`${Math.round(data.cache.hitRate * 100)}%`}
                note={`${data.cache.hits} served from ${data.cache.answers} saved answers`}
              />
              <Stat
                label="Hosted AI calls"
                value={data.ai.hostedCallsByMonth[0]?.calls ?? 0}
                note={data.ai.hostedCallsByMonth[0] ? `in ${data.ai.hostedCallsByMonth[0].month}` : 'this month'}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Section title="Questions per day (last 14 days)" empty={data.ai.questionsByDay.length === 0}>
                <ul className="space-y-1.5">
                  {data.ai.questionsByDay.map((row) => (
                    <li key={row.day} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                      <span className="text-muted-foreground">{day(row.day)}</span>
                      <span className="h-2.5 rounded-full bg-primary/80" style={{ width: `${(row.questions / maxDay) * 100}%` }} aria-hidden="true" />
                      <span className="text-right tabular-nums">{row.questions}</span>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Saved answers by model" empty={data.cache.byProvider.length === 0}>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="pb-2 font-normal">Model</th>
                      <th className="pb-2 text-right font-normal">Answers</th>
                      <th className="pb-2 text-right font-normal">Served again</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.cache.byProvider.map((row) => (
                      <tr key={row.provider} className="border-t border-border">
                        <td className="py-1.5">{PROVIDER[row.provider] ?? row.provider}</td>
                        <td className="py-1.5 text-right tabular-nums">{row.answers}</td>
                        <td className="py-1.5 text-right tabular-nums">{row.hits}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Section>
            </div>

            <Section title={`Marked not helpful (${data.review.length})`} empty={data.review.length === 0}>
              <ul className="space-y-3">
                {data.review.map((item) => (
                  <li key={item.id} className="rounded-lg border border-border p-3">
                    <p className="text-sm font-medium">{item.question}</p>
                    <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-sm text-muted-foreground">{item.answer}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">
                        {PROVIDER[item.provider] ?? item.provider} · {item.language} · {day(item.flaggedAt)}
                      </span>
                      <span className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={busyId === item.id} onClick={() => void review(item.id, 'restore')}>
                          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                          Restore
                        </Button>
                        <Button size="sm" variant="destructive" disabled={busyId === item.id} onClick={() => void review(item.id, 'discard')}>
                          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                          Discard
                        </Button>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title={`Feedback (${data.feedback.total})`} empty={data.feedback.recent.length === 0}>
              <ul className="space-y-3">
                {data.feedback.recent.map((item) => (
                  <li key={item.id} className="rounded-lg border border-border p-3">
                    <p className="whitespace-pre-wrap text-sm">{item.message}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {KIND[item.kind] ?? item.kind} · {item.email ?? 'no reply address'}
                      {item.page ? ` · ${item.page}` : ''} · {day(item.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </Section>

            <div className="grid gap-4 lg:grid-cols-2">
              <Section title="Most asked" empty={data.topQuestions.length === 0}>
                <ol className="space-y-1.5 text-sm">
                  {data.topQuestions.map((row, index) => (
                    <li key={`${row.question}-${row.locale}-${index}`} className="flex justify-between gap-3">
                      <span className="min-w-0">
                        {row.question} <span className="text-xs text-muted-foreground">({LANGUAGE[row.locale] ?? row.locale})</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{row.asked}×</span>
                    </li>
                  ))}
                </ol>
              </Section>

              <Section title="Newest people" empty={data.users.recent.length === 0}>
                <ul className="space-y-1.5 text-sm">
                  {data.users.recent.map((user) => (
                    <li key={user.email} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">
                        {user.name} <span className="text-xs text-muted-foreground">{user.email}</span>
                        {user.emailVerified ? null : <span className="ml-1 text-xs text-warning">(not confirmed)</span>}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">joined {day(user.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
