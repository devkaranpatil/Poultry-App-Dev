import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { SUPPORT_EMAIL } from '@/config/app';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import type { FeedbackKind } from '@/services/admin.service';
import { sendFeedback } from '@/services/feedback.service';
import { ReadingPage } from '../../shell/SiteShell';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { Notice } from '../../ui/States';

const MAX = 2000;
const field = 'mt-2 block w-full rounded-xl border border-input bg-background px-4 py-3 text-copy-17 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** A message to the owner; it reaches the admin page. */
function FeedbackForm() {
  const { t } = useI18n();
  const { token, user } = useAuth();
  const { pathname } = useLocation();
  const [kind, setKind] = useState<FeedbackKind>('problem');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!message.trim() || state === 'sending') return;
    setState('sending');
    setError('');
    try {
      await sendFeedback({ kind, message: message.trim(), page: pathname, ...(user ? {} : { contact: contact.trim() }) }, token);
      setState('sent');
      setMessage('');
    } catch (err) {
      setState('idle');
      setError((err instanceof Error && err.message) || t('feedback.error'));
    }
  };

  if (state === 'sent') {
    return (
      <Notice
        action={
          <Button kind="plain" onClick={() => setState('idle')}>
            {t('feedback.sendAnother')}
          </Button>
        }
      >
        {t('feedback.sent')}
      </Notice>
    );
  }

  return (
    <form id="feedback" onSubmit={submit} aria-labelledby="feedback-title" className="space-y-6">
      <div>
        <h2 id="feedback-title" className="font-display text-2xl font-bold">
          {t('feedback.title')}
        </h2>
        <p className="mt-1 leading-relaxed text-muted-foreground">{t('feedback.intro')}</p>
      </div>
      <div>
        <p className="mb-2 font-semibold">{t('feedback.kind')}</p>
        <Choices
          compact
          label={t('feedback.kind')}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'problem', label: t('feedback.kindProblem') },
            { value: 'idea', label: t('feedback.kindIdea') },
            { value: 'praise', label: t('feedback.kindPraise') },
            { value: 'other', label: t('feedback.kindOther') },
          ]}
        />
      </div>
      <div>
        <label htmlFor="feedback-message" className="font-semibold">
          {t('feedback.message')}
        </label>
        <textarea id="feedback-message" rows={5} maxLength={MAX} required value={message} onChange={(event) => setMessage(event.target.value)} className={field} />
        <p className="mt-1 text-right text-copy-14 tabular-nums text-muted-foreground">
          {message.length}/{MAX}
        </p>
      </div>
      {user ? (
        <p className="text-muted-foreground">{t('feedback.contactSignedIn')}</p>
      ) : (
        <div>
          <label htmlFor="feedback-contact" className="font-semibold">
            {t('feedback.contact')}
          </label>
          <input id="feedback-contact" type="email" autoComplete="email" value={contact} onChange={(event) => setContact(event.target.value)} className={field} />
        </div>
      )}
      {error ? (
        <p role="alert" className="font-semibold text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="w-full sm:w-auto" disabled={!message.trim() || state === 'sending'}>
        {t(state === 'sending' ? 'feedback.sending' : 'feedback.send')}
      </Button>
    </form>
  );
}

export function SupportScreen() {
  const { t } = useI18n();
  return (
    <ReadingPage title={t('support.title')} intro={t('support.subtitle')}>
      <div className="grid gap-10 lg:grid-cols-[17rem_minmax(0,40rem)] lg:gap-14">
        <dl className="space-y-5 self-start rounded-2xl bg-secondary p-5">
          <div>
            <dt className="text-muted-foreground">{t('support.email')}</dt>
            <dd>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="inline-flex min-h-12 items-center break-all font-semibold text-primary underline underline-offset-4">
                {SUPPORT_EMAIL}
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('support.responseTime')}</dt>
            <dd className="font-semibold">{t('support.responseTimeValue')}</dd>
          </div>
        </dl>
        <FeedbackForm />
      </div>
    </ReadingPage>
  );
}
