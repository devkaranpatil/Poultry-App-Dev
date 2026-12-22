import type { useI18n } from '@/context/I18nContext';
import { formatINR, formatNumber } from '@/lib/format';
import type { BargainAnswer, BargainProposal } from '@/services/calculation.service';
import type { FarmFigures, PlanOption } from '@/types/plan';
import { optionKey } from '@/types/farm';

type TranslateFn = ReturnType<typeof useI18n>['t'];

/** "₹27.9 lakh": rupees as a farmer says them, and as a voice can read them. */
export function rupees(value: number, t: TranslateFn): string {
  const amount = Math.abs(value);
  if (amount >= 1e7) return t('assist.crore', { n: formatNumber(amount / 1e7) });
  if (amount >= 1e5) return t('assist.lakh', { n: formatNumber(amount / 1e5) });
  return formatINR(amount);
}

/** "a profit of ₹2.8 lakh" or "a loss of ₹9.2 lakh". */
export const yearly = (figures: FarmFigures, t: TranslateFn) => t(figures.annualProfitInr < 0 ? 'assist.loss' : 'assist.profit', { amount: rupees(figures.annualProfitInr, t) });

const OPTION_GROUP: Record<string, string> = {
  birdType: 'bird',
  housingSystem: 'housing',
  farmingModel: 'farming',
  roofType: 'roof',
  roofSheet: 'roofSheet',
  feedingSystem: 'feeding',
};

/** A proposal's name: what is different about it. */
export function proposalTitle(proposal: Pick<BargainProposal, 'kind' | 'changes' | 'config'>, t: TranslateFn): string {
  if (proposal.kind === 'smaller' || proposal.kind === 'bigger') return t(`assist.kind.${proposal.kind}`);
  if (proposal.kind === 'contract' || proposal.kind === 'independent') return t(`assist.kind.${proposal.kind}`);
  const named = proposal.changes
    .filter((change) => change.field in OPTION_GROUP)
    // A new bird brings its own shed and way of selling along; its name says enough.
    .filter((change) => proposal.kind !== 'bird' || change.field === 'birdType')
    .map((change) => t(optionKey(OPTION_GROUP[change.field], String(change.to))));
  return named.length > 0 ? named.join(' · ') : t('assist.kind.asked');
}

/** What taking a farm does to the money, in two sentences. */
export function effect(now: FarmFigures, after: FarmFigures, t: TranslateFn): string {
  const diff = after.financedCostInr - now.financedCostInr;
  const cost = Math.abs(diff) < 1000 ? t('assist.costSame') : t(diff < 0 ? 'assist.costLess' : 'assist.costMore', { amount: rupees(diff, t) });
  return `${cost} ${t('assist.yearChange', { after: yearly(after, t), now: yearly(now, t) })}`;
}

const NOTES_IN_FRONT = new Set(['cannot-have-both', 'asked-costs-profit']);

/** The assistant's reply, for the screen and for the voice. */
export function replyText(answer: Extract<BargainAnswer, { kind: 'answer' }>, t: TranslateFn): string {
  const { note, proposals, now } = answer;
  if (proposals.length === 0) return t(`assist.note.${note ?? 'nothing-better'}`);
  const lead = note && NOTES_IN_FRONT.has(note) ? t(`assist.note.${note}`) : t(proposals.length === 1 ? 'assist.foundOne' : 'assist.found');
  const each = proposals.map((p) => `${proposalTitle(p, t)}: ${t('assist.birds', { n: formatNumber(p.figures.birds) })}. ${effect(now, p.figures, t)}`);
  return [lead, ...each].join('\n');
}

/** What a farm option gives up; `asked` is the farm the answers led to. */
export function compromise(option: Pick<PlanOption, 'kind' | 'figures'>, asked: FarmFigures, t: TranslateFn): string {
  const { figures } = option;
  const diff = (key: 'financedCostInr' | 'annualProfitInr') => rupees(figures[key] - asked[key], t);
  switch (option.kind) {
    case 'contract':
      return t('choose.giveUp.contract');
    case 'smaller':
      return figures.annualProfitInr < 0 ? t('choose.giveUp.smallerLoss') : t('choose.giveUp.smaller', { amount: diff('annualProfitInr') });
    case 'bigger':
      return t('choose.giveUp.bigger', { amount: diff('financedCostInr') });
    case 'bird':
      return t('choose.giveUp.bird');
    case 'asked':
      return figures.breakEvenPrice === null
        ? t('choose.giveUp.price')
        : t(figures.product === 'eggs' ? 'choose.giveUp.priceEggs' : 'choose.giveUp.priceMeat', { price: formatNumber(figures.breakEvenPrice) });
  }
}

export function optionTitle(option: Pick<PlanOption, 'kind' | 'plan'>, t: TranslateFn): string {
  return option.kind === 'bird' ? t('choose.kind.bird', { bird: t(optionKey('bird', String(option.plan.config.birdType))) }) : t(`choose.kind.${option.kind}`);
}

/** The options read out one after another. */
export function optionsSpeech(options: PlanOption[], t: TranslateFn): string {
  const each = options.map((option, index) =>
    t('choose.speech', {
      n: index + 1,
      title: optionTitle(option, t),
      birds: formatNumber(option.figures.birds),
      cost: rupees(option.figures.financedCostInr, t),
      result: yearly(option.figures, t),
      giveUp: compromise(option, options[0].figures, t),
    })
  );
  return [t('choose.speechIntro', { n: options.length }), ...each, t('choose.speechEnd')].join('\n');
}
