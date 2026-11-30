import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SiteHeader } from '@/components/layout/SiteChrome';
import { toast } from '@/components/ui/sonner';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { listConfigurations } from '@/services/configuration.service';
import { normalizeFarmConfig } from '@/types/farm';

/** /farm/open/:projectId — puts a saved project into the draft, then shows the farm. */
export default function FarmOpen() {
  const { t } = useI18n();
  const { token } = useAuth();
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setFailed(false);
    listConfigurations(token)
      .then((items) => {
        if (cancelled) return;
        const item = items.find((candidate) => candidate.id === projectId);
        if (!item) {
          setMissing(true);
          return;
        }
        saveDraft(normalizeFarmConfig(item.config));
        toast(t('dashboard.opened', { name: item.name }));
        // `opened` tells the farm page not to also announce a restored draft.
        navigate('/farm', { replace: true, state: { opened: true } });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token, projectId, navigate, t, attempt]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        {failed ? (
          <>
            <p role="alert" className="font-display text-lg font-extrabold">{t('farm.openFailed')}</p>
            <Button type="button" size="lg" className="mt-4" onClick={() => setAttempt((n) => n + 1)}>
              {t('start.result.retry')}
            </Button>
          </>
        ) : missing ? (
          <>
            <p className="font-display text-lg font-extrabold">{t('farm.notFound')}</p>
            <Link to="/dashboard" className="mt-4 inline-flex min-h-11 items-center font-semibold text-primary underline">
              {t('farm.toDashboard')}
            </Link>
          </>
        ) : (
          <p role="status" className="text-muted-foreground">
            {t('farm.opening')}
          </p>
        )}
      </main>
    </div>
  );
}
