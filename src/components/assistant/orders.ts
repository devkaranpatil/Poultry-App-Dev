import type { useI18n } from '@/context/I18nContext';
import QUESTION_WORDS from '../../../shared/question-words.json';
import { applyActions, type ActionResult, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import type { ServerQuestion } from '@/services/calculation.service';
import { isNamed, placeIn, readReply, spoken, tidy } from '@/lib/spokenAnswers';
import { refusalQuestion, type Asked, type Money } from './orderText';

type TranslateFn = ReturnType<typeof useI18n>['t'];

/** What the farm screens let the guide do. A page without it can only be offered farms. */
export interface FarmHands {
  farm: FarmState;
  act: (actions: FarmAction[]) => ActionResult;
  /** False when there was nothing to do again. */
  redo: () => boolean;
  /** The figures of exactly this farm; null until they are worked out. */
  money: Money | null;
  /** The figures of this farm could not be worked out. */
  failed: boolean;
  /** What to say when asked to save. */
  saveText: string;
}

/** Something the page does for the guide that takes time or asks back: open another farm. A newer order aborts it. */
export type GuideCommand = (guide: { tell: (text: string) => void; ask: (question: OpenQuestion) => void; signal: AbortSignal }) => void | Promise<void>;

/** An answer that can be tapped; `run` when it does something other than change the farm. */
export type OpenChoice = Asked['choices'][number] & { run?: GuideCommand };

/** A question still open, with what the browser needs to understand its answer. */
export interface OpenQuestion extends Omit<Asked, 'choices'> {
  choices: OpenChoice[];
  /** Which choice the words mean, for a question that knows better than its labels. */
  read?: (said: string) => OpenChoice | null;
  /** Asked by the browser itself, so its answer is read here and not by the server. */
  local?: boolean;
  /** An offer with a price: sent with what is said next, which may put it right; unread words drop the offer. */
  correct?: ServerQuestion;
  /** A move to this state waits for its district. */
  move?: { state: string; actions: FarmAction[] };
}

/** The farm after an order, or the question to ask before anything is changed. */
export function tryOrder(farm: FarmState, actions: FarmAction[], t: TranslateFn): { farm: FarmState } | { question: OpenQuestion } {
  const result = applyActions(farm, actions);
  if (!result.ok) {
    const asked = refusalQuestion(result.refusal, actions, farm, t);
    // "Which house?" may be answered in words, which the server reads for every question of this kind.
    return { question: { ...asked, local: asked.id !== 'which-house' } };
  }
  const { state, district } = result.farm.config;
  // Without a district there is no weather, and so no figures: a move waits until it is known.
  if (farm.config.district && !district) return { question: { id: 'district', local: true, text: t('order.district', { state }), choices: [], move: { state, actions } } };
  return { farm: result.farm };
}

/** The actions an answer to the browser's own question stands for; [] leaves the farm as it is; null when it is no answer. */
export function readOwnAnswer(question: OpenQuestion, said: string): FarmAction[] | null {
  if (question.move) {
    const place = placeIn(said, question.move.state);
    return place?.district && place.state === question.move.state ? [...question.move.actions, { action: 'district', to: place.district }] : null;
  }
  const reply = readReply(said);
  if (reply === 'no') return [];
  if (reply === 'yes') return question.choices.find((each) => each.id === 'yes')?.actions ?? null;
  const text = tidy(said);
  const named = question.choices.filter((each) => text.includes(tidy(each.label)));
  return named.length === 1 ? named[0].actions : null;
}

/** The answer whose button was read aloud, word for word. */
export const choiceSaid = (question: OpenQuestion, said: string) => question.choices.find((each) => spoken(each.label) === spoken(said)) ?? null;

/** What is moved has to be the farm: a door or a water tank is moved too. */
const THE_FARM = /\b(farm|district|state)\b|फार्म|खेत|शेत|जिल[ाे]|जिल्ह|राज्य|जगह|ठिकाण/;
const MOVING = /\b(move|shift|district|state)\b|ले (जाओ|चलो|जाना)|जिल[ाे]|राज्य|जगह बदल|हलव|जिल्ह|ठिकाण बदल|फार्म.*(में है|मध्ये आहे|त आहे)$/;

/** "फार्म पुणे में ले जाओ": the server knows places in English letters only. */
export function readMove(said: string, state: string): FarmAction[] | null {
  const text = tidy(said).replace(/[.!?।]+$/, '');
  if (!MOVING.test(text) || !THE_FARM.test(text) || text.split(/\s+/).length > 8 || isQuestion(said)) return null;
  // Marathi joins "to" and "in" to the name, and bends it: "नाशिकला", "पुण्याला".
  const named = text.replace(/(\S{2,}?)(ला|मध्ये)(?=\s|$)/g, (_, name: string) => name.replace(/्या$/, 'े'));
  const place = placeIn(named, state);
  if (!place?.state || !isNamed(named, place.district || place.state)) return null;
  return [{ action: 'state', to: place.state }, ...(place.district ? [{ action: 'district', to: place.district }] : [])];
}

const [POLITE_ORDER, ASKED_POLITELY, ASKED] = [QUESTION_WORDS.politeOrder, QUESTION_WORDS.askedPolitely, QUESTION_WORDS.asked].map((source) => new RegExp(source));

/** A question is for the advisor; it is not sent to be read as an order. */
export const isQuestion = (said: string) => {
  const text = tidy(said);
  // "Could you make it longer?" is a polite order, unless it asks to be told something.
  return (POLITE_ORDER.test(text) ? ASKED_POLITELY : ASKED).test(text);
};
