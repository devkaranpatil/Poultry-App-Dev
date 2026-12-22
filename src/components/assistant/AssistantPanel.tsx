import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Loader2, Mic, MicOff, Square, Undo2, Volume2, VolumeX } from 'lucide-react';
import { MessageBubble } from '@/components/advisor/AdvisorChat';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useI18n } from '@/context/I18nContext';
import { getSound, readToEnd, unlockSound } from '@/lib/guideVoice';
import { useSpeechInput } from '@/hooks/useSpeechInput';
import { formatNumber } from '@/lib/format';
import type { BargainProposal } from '@/services/calculation.service';
import type { FarmFigures } from '@/types/plan';
import { cn } from '@/lib/utils';
import { forVoice, type FarmAssistantState } from './useFarmAssistant';
import { proposalTitle, rupees } from './words';

const TRY = ['assist.try.1', 'assist.try.2', 'assist.try.3', 'assist.try.4'];

/** Now and after, side by side. */
function BeforeAfter({ now, after }: { now: FarmFigures; after: FarmFigures }) {
  const { t } = useI18n();
  const payback = (f: FarmFigures) => (f.paybackYears === null ? '–' : t('returns.paybackYears', { years: formatNumber(f.paybackYears) }));
  const result = (f: FarmFigures) => (f.annualProfitInr < 0 ? t('assist.lossShort', { amount: rupees(f.annualProfitInr, t) }) : rupees(f.annualProfitInr, t));
  const rows: Array<{ label: string; now: string; after: string; better: number }> = [
    { label: t('assist.row.birds'), now: formatNumber(now.birds), after: formatNumber(after.birds), better: 0 },
    { label: t('assist.row.start'), now: rupees(now.financedCostInr, t), after: rupees(after.financedCostInr, t), better: now.financedCostInr - after.financedCostInr },
    { label: t('assist.row.year'), now: result(now), after: result(after), better: after.annualProfitInr - now.annualProfitInr },
    { label: t('assist.row.payback'), now: payback(now), after: payback(after), better: 0 },
  ];
  return (
    <table className="mt-3 w-full text-copy-14">
      <thead>
        <tr className="text-muted-foreground">
          <th className="sr-only">{t('assist.row.what')}</th>
          <th className="pb-1 text-right font-normal">{t('assist.now')}</th>
          <th className="pb-1 pl-3 text-right font-normal">{t('assist.after')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className="border-t border-border">
            <th scope="row" className="py-1.5 pr-2 text-left font-normal text-muted-foreground">{row.label}</th>
            <td className="py-1.5 text-right tabular-nums">{row.now}</td>
            <td className={cn('py-1.5 pl-3 text-right font-semibold tabular-nums', Math.abs(row.better) >= 1000 && (row.better > 0 ? 'text-success' : 'text-destructive'))}>{row.after}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Proposal({ proposal, now, onTake }: { proposal: BargainProposal; now: FarmFigures; onTake?: () => void }) {
  const { t } = useI18n();
  const title = proposalTitle(proposal, t);
  return (
    <li className="rounded-xl border border-border bg-card p-4" data-testid="proposal">
      <h4 className="font-display text-lg font-bold leading-snug">{title}</h4>
      <BeforeAfter now={now} after={proposal.figures} />
      {proposal.land?.fits === false ? <p className="mt-2 text-copy-14 font-semibold text-destructive">{t('assist.landShort')}</p> : null}
      {onTake ? (
        <Button type="button" className="mt-3 min-h-11 w-full" onClick={onTake} aria-label={`${t('assist.apply')}: ${title}`}>
          {t('assist.apply')}
        </Button>
      ) : null}
    </li>
  );
}

/** The conversation, its question box and its voice. Give it a height to fill. */
export function AssistantPanel({ state, greeting, examples = TRY, actions, onListening, className }: {
  state: FarmAssistantState;
  greeting: string;
  /** Message keys of things to say. */
  examples?: string[];
  /** Buttons under the greeting. */
  actions?: ReactNode;
  onListening?: (listening: boolean) => void;
  className?: string;
}) {
  const { t, language } = useI18n();
  const { items, isCurrent, busy, send, take, undo, voice, readAloud, setReadAloud, ai } = state;
  const [draft, setDraft] = useState('');
  // In a spoken talk what was heard is sent, and the microphone opens again after the reply. With the voice off it
  // waits in the box to be checked.
  const talking = useRef(false);
  const speech = useSpeechInput({
    locale: language,
    onText: setDraft,
    onDone: (text) => {
      if (getSound()) submit(text, true);
    },
  });
  const { listening, start: startListening } = speech;
  useEffect(() => onListening?.(listening), [listening, onListening]);
  const finished = readToEnd.use();
  const lastFinished = useRef(finished);
  useEffect(() => {
    if (finished === lastFinished.current) return;
    lastFinished.current = finished;
    // Trying out a voice in the settings is not part of the talk.
    if (talking.current && getSound() && finished?.id !== 'voice-sample') startListening('');
  }, [finished, startListening]);

  // Said once on arriving, when the voice is on and the talk has not begun.
  const greet = useRef(false);
  useEffect(() => {
    if (greet.current) return;
    greet.current = true;
    if (getSound() && items.length === 0) voice.speak('greeting', greeting);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arriving
  }, []);
  const list = useRef<HTMLDivElement>(null);

  // The latest question goes to the top of the panel with its answer under it, so an answer is read from its start.
  // Only the panel scrolls, never the page.
  useEffect(() => {
    const box = list.current;
    const latest = box?.querySelector<HTMLElement>('[data-latest="true"]');
    if (box && latest) box.scrollTo?.({ top: latest.offsetTop - 12, behavior: 'smooth' });
  }, [items, busy]);

  // The farmer's last words, or the assistant's word on a change taken since.
  const latestAt = items.reduce((at, item, index) => (item.from === 'farmer' || (item.from === 'assistant' && !item.answer && items[index - 1]?.from !== 'farmer') ? index : at), -1);
  const submit = (text: string, spoken = false) => {
    if (!text.trim() || busy) return;
    unlockSound();
    talking.current = spoken;
    speech.cancel();
    voice.stop();
    setDraft('');
    void send(text);
  };
  const listen = (id: string, text: string) =>
    voice.supported ? (
      <button
        type="button"
        onClick={() => (voice.speaking === id ? voice.stop() : voice.speak(id, text))}
        className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-copy-14 font-semibold text-primary hover:bg-accent"
      >
        {voice.speaking === id ? <Square className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
        {t(voice.speaking === id ? 'assist.stopVoice' : 'assist.listen')}
      </button>
    ) : null;

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div ref={list} className="custom-scrollbar relative min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4" role="log" aria-label={t('assist.title')}>
        <div>
          <p className="whitespace-pre-line text-copy-16 leading-relaxed">{greeting}</p>
          {listen('greeting', greeting)}
          {voice.supported ? null : <p className="mt-1 text-copy-14 text-muted-foreground">{t('assist.noVoice')}</p>}
        </div>
        {actions}
        {items.length === 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label={t('assist.tryLabel')}>
            {examples.map((key) => (
              <li key={key}>
                <button type="button" onClick={() => submit(t(key))} className="min-h-11 rounded-full border border-input bg-card px-4 py-2 text-left text-copy-15 hover:bg-accent hover:text-accent-foreground">
                  {t(key)}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {items.map((item, position) => {
          if (item.from === 'farmer')
            return (
              <p key={item.id} data-latest={position === latestAt} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-copy-16 text-primary-foreground">
                {item.text}
              </p>
            );
          if (item.from === 'advisor') {
            const message = ai.messages[item.index];
            const design = message?.scenario?.design;
            if (!message) return ai.chatError ? <p key={item.id} role="alert" className="text-copy-15 text-destructive">{t(ai.chatError)}</p> : null;
            const pending = ai.chatStreaming && item.index === ai.messages.length - 1;
            return (
              <div key={item.id}>
                <MessageBubble message={message} pending={pending} onVote={(vote) => void ai.rateAnswer(item.index, vote)} />
                {!pending && message.content ? listen(item.id, forVoice(message.content)) : null}
                {design && !pending && isCurrent(item) ? (
                  <Button type="button" className="mt-2 min-h-11 w-full" onClick={() => take(design, message.scenario?.scenario)}>
                    {t('assist.apply')}
                  </Button>
                ) : null}
              </div>
            );
          }
          const { answer, undo: before } = item;
          return (
            <div key={item.id} data-latest={position === latestAt}>
              {/* With farms to show, the first line says it all; the voice reads the rest. */}
              <p className="whitespace-pre-line text-copy-16 leading-relaxed">{answer && answer.proposals.length > 0 ? item.text.split('\n')[0] : item.text}</p>
              {answer && answer.proposals.length > 0 ? (
                <ul className="mt-3 space-y-3">
                  {answer.proposals.map((proposal, index) => (
                    <Proposal key={index} proposal={proposal} now={answer.now} onTake={isCurrent(item) ? () => take(proposal, proposal.figures) : undefined} />
                  ))}
                </ul>
              ) : null}
              {before && isCurrent(item) ? (
                <Button type="button" variant="outline" className="mt-2 min-h-11" onClick={() => undo(item.id, before)}>
                  <Undo2 className="h-4 w-4" aria-hidden />
                  {t('assist.undo')}
                </Button>
              ) : null}
              {listen(item.id, item.text)}
            </div>
          );
        })}
        {busy && !ai.chatStreaming ? (
          <p role="status" className="flex items-center gap-2 text-copy-15 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('assist.working')}
          </p>
        ) : null}
      </div>

      <form
        className="shrink-0 border-t border-border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit(draft);
        }}
      >
        <div className="flex items-end gap-2">
          {speech.supported ? (
            <Button
              type="button"
              size="icon"
              variant={speech.listening ? 'default' : 'outline'}
              className="h-12 w-12 shrink-0 rounded-full"
              aria-pressed={speech.listening}
              aria-label={t(speech.listening ? 'ai.voiceStop' : 'assist.speak')}
              onClick={() => {
                voice.stop();
                unlockSound();
                talking.current = false;
                if (speech.listening) speech.stop();
                else speech.start(draft);
              }}
            >
              {speech.listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </Button>
          ) : null}
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit(draft);
              }
            }}
            rows={1}
            maxLength={500}
            placeholder={t('assist.placeholder')}
            aria-label={t('assist.placeholder')}
            className="min-h-12 flex-1 resize-none rounded-xl py-3 text-copy-16"
          />
          {ai.chatStreaming ? (
            <Button type="button" size="icon" variant="outline" className="h-12 w-12 shrink-0 rounded-full" onClick={ai.stopChat} aria-label={t('ai.stop')}>
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="submit" size="icon" className="h-12 w-12 shrink-0 rounded-full" disabled={!draft.trim() || busy} aria-label={t('assist.send')}>
              <ArrowUp className="h-5 w-5" />
            </Button>
          )}
        </div>
        {speech.listening ? (
          <p role="status" className="mt-2 text-copy-14 font-semibold text-primary">{t('ai.listening')}</p>
        ) : speech.error ? (
          <p role="alert" className="mt-2 text-copy-14 text-destructive">
            {t(speech.error === 'denied' ? 'ai.voiceDenied' : speech.error === 'no-speech' ? 'ai.voiceNoSpeech' : 'ai.voiceFailed')}
          </p>
        ) : null}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
          {voice.supported ? (
            <button
              type="button"
              aria-pressed={readAloud}
              onClick={() => setReadAloud(!readAloud)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-copy-14 font-semibold hover:bg-accent"
            >
              {readAloud ? <Volume2 className="h-4 w-4" aria-hidden /> : <VolumeX className="h-4 w-4" aria-hidden />}
              {t(readAloud ? 'assist.voiceOn' : 'assist.voiceOff')}
            </button>
          ) : null}
          {speech.supported ? <p className="min-w-0 flex-1 basis-48 text-label-13 leading-snug text-muted-foreground">{t('assist.micNote')}</p> : null}
        </div>
      </form>
    </div>
  );
}
