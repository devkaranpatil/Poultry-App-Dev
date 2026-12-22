import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SiteHeader } from '@/components/layout/SiteChrome';
import { toast } from '@/components/ui/sonner';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { pushLeftover } from '@/lib/farmSync';
import { loadOpenFarm, saveOpenFarm } from '@/lib/openFarm';
import { saveDraft } from '@/lib/configPersistence';
import { listConfigurations } from '@/services/configuration.service';
import { normalizeFarmConfig } from '@/types/farm';

/** /farm/open/:projectId — puts a saved project into the draft, then shows the farm. */
export default function FarmOpen() {
  const { t } = useI18n();
  const { token, user } = useAuth();
  const owner = user?.id ?? null;
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setFailed(false);
    // Changes to the farm open before this one that are only on this device are sent first, so none are lost.
    pushLeftover(token, owner)
      .then((clear) => {
        if (!clear) {
          // This very farm has changes that could not be sent: go on with it as it is here.
          if (loadOpenFarm()?.id === projectId) return null;
          throw new Error('unsaved changes');
        }
        return listConfigurations(token);
      })
      .then((items) => {
        if (cancelled) return;
        if (items === null) {
          navigate('/farm', { replace: true, state: { opened: true } });
          return;
        }
        const item = items.find((candidate) => candidate.id === projectId);
        if (!item) {
          setMissing(true);
          return;
        }
        const config = normalizeFarmConfig(item.config);
        saveDraft(config);
        saveOpenFarm({ id: item.id, owner, onServer: true, updatedAt: item.updatedAt, dirty: false, name: item.name, config, assumptions: item.assumptions ?? {}, loanTerms: item.loanTerms ?? null });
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
  }, [token, owner, projectId, navigate, t, attempt]);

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
