import { useEffect, useRef, useState } from 'react';
import { mouthNow, speakingId } from '@/lib/guideVoice';
import { cn } from '@/lib/utils';
import type { GuidePersonId } from '@/services/voice.service';
import './guide.css';

export type GuideMood = 'idle' | 'listening' | 'thinking';
const FACES = ['rest', 'blink', 'small', 'open', 'round'] as const;

/** The guide, drawn by scripts/render-art. The mouth follows the voice that is heard. Decorative: words beside it say the same. */
export function GuidePerson({ person, mood = 'idle', className }: { person: GuidePersonId; mood?: GuideMood; className?: string }) {
  const speaking = speakingId.use() !== null;
  const body = useRef<HTMLDivElement>(null);
  // The speaking faces are only fetched once there is something to say.
  const [spoke, setSpoke] = useState(speaking);
  if (speaking && !spoke) setSpoke(true);

  useEffect(() => {
    const show = (face: string) => body.current && (body.current.dataset.face = face);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (speaking) {
      const timer = window.setInterval(() => show(mouthNow(performance.now())), 80);
      return () => {
        window.clearInterval(timer);
        show('rest');
      };
    }
    let timer = 0;
    const open = () => {
      show('rest');
      timer = window.setTimeout(shut, 2400 + Math.random() * 3200);
    };
    const shut = () => {
      show('blink');
      timer = window.setTimeout(open, 130);
    };
    open();
    return () => window.clearTimeout(timer);
  }, [speaking]);

  const state = mood !== 'idle' ? mood : speaking ? 'speaking' : 'idle';
  return (
    <div className={cn('guide', className)} data-state={state} data-testid="guide-person" data-person={person} aria-hidden>
      <span className="guide-ring" />
      <span className="guide-ring" />
      <div className="guide-frame">
        <div ref={body} className="guide-body" data-face="rest">
          {FACES.slice(0, spoke ? 5 : 2).map((face) => (
            <img key={face} data-face={face} src={`/images/art/guide-${person}-${face}-320.webp`} width={320} height={320} alt="" draggable={false} />
          ))}
        </div>
      </div>
      {state === 'thinking' ? (
        <span className="guide-dots">
          <i />
          <i />
          <i />
        </span>
      ) : null}
    </div>
  );
}
