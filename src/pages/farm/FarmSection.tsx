import type { ComponentProps } from 'react';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { SectionPage } from '@/components/farm/sections/SectionPage';
import { AskAiSection } from '@/components/farm/sections/AskAiSection';
import { isSectionId } from '@/components/farm/sections/sectionContent';
import { useI18n } from '@/context/I18nContext';
import { MONEY_SUBSTEPS } from '@/lib/farmPaths';
import { FarmStatus } from './FarmStatus';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ask AI with this farm's own prices, not the defaults. */
function FarmAskAi(props: Omit<ComponentProps<typeof AskAiSection>, 'assumptions'>) {
  const farm = useFarm();
  return <AskAiSection {...props} assumptions={farm.assumptions} />;
}

/** /farm/:param — a section of the farmer's farm; a saved project's id goes to /farm/open/:id. */
export default function FarmSection() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { param } = useParams();
  const base = useFarmBase();
  if (param && UUID.test(param)) return <Navigate to={base === '/farm' ? `/farm/open/${param}` : base} replace />;
  if (!isSectionId(param)) return <Navigate to={base} replace />;
  const sectionId = param;

  let more: Array<{ to: string; label: string }> = [];
  if (sectionId === 'money') more = MONEY_SUBSTEPS.map((step) => ({ to: `${base}/money/${step}`, label: t(`ws.steps.${step}`) }));
  if (sectionId === 'sheds') more = [{ to: `${base}/sheds/site`, label: t('ws.steps.site') }];

  const extra =
    more.length > 0 ? (
      <section aria-labelledby="part-more" className="surface p-5">
        <h2 id="part-more" className="font-display text-lg font-extrabold">
          {t('farm.more')}
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {more.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="flex min-h-11 items-center rounded-lg border border-border px-3 font-semibold hover:border-primary/40">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  return (
    <FarmStatus>
      {(facts) => (
        <SectionPage
          plan={facts}
          sectionId={sectionId}
          basePath={base}
          extra={extra}
          onCustomise={() => navigate(`${base}/design`)}
          askSlot={<FarmAskAi plan={facts} sectionId={sectionId} />}
        />
      )}
    </FarmStatus>
  );
}
