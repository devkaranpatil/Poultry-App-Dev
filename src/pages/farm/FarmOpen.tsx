import { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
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
        navigate('/farm', { replace: true });
      })
      .catch(() => {
        if (!cancelled) setMissing(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token, projectId, navigate, t]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        {missing ? (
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
