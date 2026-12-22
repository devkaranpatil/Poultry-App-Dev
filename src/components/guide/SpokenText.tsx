import type { CSSProperties } from 'react';
import { sentencesOf, spokenNow } from '@/lib/guideVoice';

/**
 * Words that light up as the guide says them. `line` is all of what is being said and `from` is where `text` starts in
 * it; while something else, or nothing, is said the words simply stand there.
 */
export function SpokenText({ text, line = text, from = 0, wordClass, wordStyle }: {
  text: string;
  line?: string;
  from?: number;
  wordClass?: string;
  wordStyle?: (index: number) => CSSProperties;
}) {
  const now = spokenNow.use();
  const at = now?.line === line ? now.at - from : null;
  const words = [...text.matchAll(/\S+/g)];
  return (
    <>
      {words.map((word, index) => {
        const start = word.index;
        const next = words[index + 1]?.index ?? text.length + 1;
        const said = at === null ? undefined : at >= next ? 'past' : at >= start ? 'now' : 'next';
        return (
          <span key={`${index}${word[0]}`} className={wordClass} style={wordStyle?.(index)}>
            <span className="spoken" data-said={said}>
              {word[0]}
            </span>
            {index < words.length - 1 ? ' ' : null}
          </span>
        );
      })}
    </>
  );
}

/** Only the sentence being said, its words lighting up: the line under the voice. */
export function SpokenSentence({ line }: { line: string }) {
  const at = spokenNow.use()?.at ?? 0;
  let from = 0;
  let shown = '';
  for (const sentence of sentencesOf(line)) {
    const start = line.indexOf(sentence, from + shown.length);
    if (start > at && shown) break;
    from = start;
    shown = sentence;
  }
  return <SpokenText text={shown} line={line} from={from} />;
}
