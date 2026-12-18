import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, Loader2, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { sendFeedback } from '@/services/feedback.service';
import type { FeedbackKind } from '@/services/admin.service';

const KINDS: Array<{ value: FeedbackKind; label: string }> = [
  { value: 'problem', label: 'feedback.kindProblem' },
  { value: 'idea', label: 'feedback.kindIdea' },
  { value: 'praise', label: 'feedback.kindPraise' },
  { value: 'other', label: 'feedback.kindOther' },
];
const MAX = 2000;

/** The "Send feedback" form; messages reach the owner's admin page. */
export function FeedbackForm() {
  const { t } = useI18n();
  const { token, user } = useAuth();
  const location = useLocation();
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
      await sendFeedback(
        { kind, message: message.trim(), page: location.pathname, ...(user ? {} : { contact: contact.trim() }) },
        token
      );
      setState('sent');
      setMessage('');
    } catch (err) {
      setState('idle');
      setError((err instanceof Error && err.message) || t('feedback.error'));
    }
  };

  if (state === 'sent') {
    return (
      <div className="surface flex flex-col items-start gap-3 p-6" role="status">
        <p className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
          {t('feedback.sent')}
        </p>
        <Button variant="outline" size="sm" onClick={() => setState('idle')}>
          {t('feedback.sendAnother')}
        </Button>
      </div>
    );
  }

  return (
    <form id="feedback" onSubmit={submit} className="surface space-y-4 p-6" aria-labelledby="feedback-title">
      <div>
        <h2 id="feedback-title" className="flex items-center gap-2 text-lg font-bold">
          <MessageSquare className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          {t('feedback.title')}
        </h2>
        <p className="mt-1 text-copy-15 text-muted-foreground">{t('feedback.intro')}</p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">{t('feedback.kind')}</legend>
        <div className="flex flex-wrap gap-2">
          {KINDS.map((option) => (
            <label
              key={option.value}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                kind === option.value ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:border-primary/40'
              }`}
            >
              <input
                type="radio"
                name="feedback-kind"
                value={option.value}
                checked={kind === option.value}
                onChange={() => setKind(option.value)}
                className="sr-only"
              />
              {t(option.label)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="feedback-message">{t('feedback.message')}</Label>
        <Textarea
          id="feedback-message"
          value={message}
          onChange={(event) => setMessage(event.target.value.slice(0, MAX))}
          rows={5}
          maxLength={MAX}
          required
        />
        <p className="text-right text-xs tabular-nums text-muted-foreground">
          {message.length}/{MAX}
        </p>
      </div>

      {user ? (
        <p className="text-sm text-muted-foreground">{t('feedback.contactSignedIn')}</p>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="feedback-contact">{t('feedback.contact')}</Label>
          <Input id="feedback-contact" type="email" autoComplete="email" value={contact} onChange={(event) => setContact(event.target.value)} />
        </div>
      )}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <Button type="submit" disabled={!message.trim() || state === 'sending'}>
        {state === 'sending' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {state === 'sending' ? t('feedback.sending') : t('feedback.send')}
      </Button>
    </form>
  );
}
