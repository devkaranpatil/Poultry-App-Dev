import { AlertTriangle, BookOpen, ChevronDown, Clock, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import type { AiScenario, AiVote, ChatMessage } from '@/services/ai.service';
import { formatINRCompact, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

/** The figures the planner calculated for a "what if" answer, now and with the change. */
function ScenarioTable({ scenario }: { scenario: AiScenario }) {
  const { t } = useI18n();
  if (scenario.error) {
    return <p className="mt-3 text-xs text-muted-foreground">{t('ai.whatIfError', { error: scenario.error })}</p>;
  }
  const { baseline, scenario: next } = scenario;
  if (!baseline || !next) return null;
  const money = (value: number | null) => (value === null ? '—' : formatINRCompact(value));
  const payback = (value: number | null) => (value === null ? '—' : t('returns.paybackYears', { years: formatNumber(value) }));
  const breakEven = (figures: typeof baseline) =>
    figures.breakEvenPrice === null
      ? '—'
      : t(figures.product === 'eggs' ? 'returns.perEgg' : 'returns.perKg', { price: formatNumber(figures.breakEvenPrice) });
  const rows: Array<[string, string, string]> = [
    [t('ai.whatIfBirds'), formatNumber(baseline.birds), formatNumber(next.birds)],
    [t('ai.whatIfCost'), money(baseline.capitalCostInr), money(next.capitalCostInr)],
    [t('ai.whatIfSubsidy'), money(baseline.subsidyInr), money(next.subsidyInr)],
    [t('ai.whatIfNet'), money(baseline.netInvestmentInr), money(next.netInvestmentInr)],
    [t('ai.whatIfProfit'), money(baseline.annualProfitInr), money(next.annualProfitInr)],
    [t('ai.whatIfPayback'), payback(baseline.paybackYears), payback(next.paybackYears)],
    [t('ai.whatIfBreakEven'), breakEven(baseline), breakEven(next)],
  ];
  return (
    <div className="mt-3 overflow-hidden rounded-lg border border-border bg-background">
      <table className="w-full text-xs" aria-label={t('ai.whatIfTitle')}>
        <caption className="border-b border-border bg-muted/50 px-3 py-2 text-left font-medium text-foreground">{t('ai.whatIfTitle')}</caption>
        <thead>
          <tr className="text-muted-foreground">
            <th className="px-3 pt-2 text-left font-normal" />
            <th className="px-3 pt-2 text-right font-normal">{t('ai.whatIfNow')}</th>
            <th className="px-3 pt-2 text-right font-normal">{t('ai.whatIfChanged')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, now, changed]) => (
            <tr key={label} className="border-t border-border/60 first:border-t-0">
              <td className="px-3 py-1.5 text-muted-foreground">{label}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{now}</td>
              <td className="px-3 py-1.5 text-right font-medium tabular-nums">{changed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Where an answer came from, folded into one line until the farmer wants to check it. */
function SourceList({ message }: { message: ChatMessage }) {
  const { t } = useI18n();
  const sources = message.sources ?? [];
  if (sources.length === 0) return null;
  const label = sources[0].cited ? t('ai.sources') : t('ai.relatedSources');
  return (
    <details className="group mt-3 rounded-lg border border-border bg-background text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        {label} ({sources.length})
        <ChevronDown className="ml-auto h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ol className="space-y-1 border-t border-border px-3 py-2 leading-snug text-muted-foreground" aria-label={label}>
        {sources.map((source) => (
          <li key={source.n}>
            [{source.n}]{' '}
            {source.url ? (
              <a href={source.url} target="_blank" rel="noreferrer noopener" className="text-foreground underline underline-offset-2 hover:text-primary">
                {source.title}
              </a>
            ) : (
              <span className="text-foreground">{source.title}</span>
            )}
            {' · '}
            {source.publisher}
          </li>
        ))}
      </ol>
    </details>
  );
}

const PROVIDER_LABEL: Record<string, string> = { primary: 'ai.provider.primary', nvidia: 'ai.provider.nvidia', local: 'ai.provider.local' };

/** Who wrote a finished answer, a note when the slow server model did, and 👍/👎 on answers the server saved. */
function AnswerFooter({ message, onVote }: { message: ChatMessage; onVote?: (vote: AiVote) => void }) {
  const { t } = useI18n();
  const labelKey = message.cached ? 'ai.provider.saved' : message.provider ? PROVIDER_LABEL[message.provider] : undefined;
  if (!labelKey && !message.cacheId) return null;
  const voteButton = (vote: AiVote, label: string, Icon: typeof ThumbsUp) => (
    <button
      type="button"
      onClick={() => onVote?.(vote)}
      disabled={Boolean(message.vote) || !onVote}
      aria-label={label}
      aria-pressed={message.vote === vote}
      title={label}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:hover:bg-transparent',
        message.vote === vote && 'text-primary',
        message.vote && message.vote !== vote && 'opacity-40'
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
  return (
    <div className="mt-3 border-t border-border pt-2">
      {message.provider === 'local' && !message.cached ? (
        <p className="mb-2 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground" role="note">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t('ai.slowMode')}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        {labelKey ? <span className="text-label-12 text-muted-foreground">{t('ai.answeredBy', { name: t(labelKey) })}</span> : <span />}
        {message.cacheId ? (
          <span className="flex items-center">
            {message.vote ? <span className="mr-1 text-label-12 text-muted-foreground">{t('ai.feedbackThanks')}</span> : null}
            {voteButton('up', t('ai.helpful'), ThumbsUp)}
            {voteButton('down', t('ai.notHelpful'), ThumbsDown)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** One answer of the advisor: its words, any what-if figures, what could not be checked, its sources and who wrote it. */
export function AdvisorAnswer({ message, pending, onVote }: { message: ChatMessage; pending: boolean; onVote?: (vote: AiVote) => void }) {
  const { t } = useI18n();
  return (
    <div className="text-copy-16 leading-relaxed text-foreground">
      <div className="whitespace-pre-wrap">{message.content}</div>
      {message.scenario ? <ScenarioTable scenario={message.scenario} /> : null}
      {message.unverified && message.unverified.length > 0 ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-md bg-warning/10 px-3 py-2 text-xs leading-snug text-warning" role="note">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {t('ai.unverified')} {message.unverified.join(', ')}
          </span>
        </p>
      ) : null}
      <SourceList message={message} />
      {pending ? null : <AnswerFooter message={message} onVote={onVote} />}
    </div>
  );
}
