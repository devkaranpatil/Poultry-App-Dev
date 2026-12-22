import { useI18n } from '@/context/I18nContext';
import { ReadingPage } from '../../shell/SiteShell';

const PRIVACY = ['collect', 'use', 'share', 'retention', 'cookies', 'security', 'choices', 'rights', 'contact'];
const TERMS = ['use', 'accounts', 'estimates', 'advice', 'availability', 'liability', 'contact'];
// Kukkut sets no cookies (checked 2026-11-29: no document.cookie writes in use; sign-in and preferences live in
// localStorage under the farm.* keys). Keep this page in step if that ever changes.
const COOKIES = ['none', 'storage', 'offline', 'analytics', 'choices'];
const STORED = ['session', 'prefs', 'draft'];

function Policy({ page, sections }: { page: 'privacy' | 'terms' | 'cookies'; sections: string[] }) {
  const { t } = useI18n();
  return (
    <ReadingPage title={t(`${page}.title`)} intro={t('legal.lastUpdated')} sections={sections.map((id) => ({ id, title: t(`${page}.${id}Title`) }))}>
      {sections.map((id) => (
        <section key={id}>
          <h2 id={id}>{t(`${page}.${id}Title`)}</h2>
          <p>{t(`${page}.${id}Body`)}</p>
          {page === 'cookies' && id === 'storage' ? (
            <ul className="mt-3 list-disc space-y-2 pl-5">
              {STORED.map((item) => (
                <li key={item}>{t(`cookies.item.${item}`)}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </ReadingPage>
  );
}

export const PrivacyScreen = () => <Policy key="privacy" page="privacy" sections={PRIVACY} />;
export const TermsScreen = () => <Policy key="terms" page="terms" sections={TERMS} />;
export const CookiesScreen = () => <Policy key="cookies" page="cookies" sections={COOKIES} />;
