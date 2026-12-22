import { useEffect, useRef } from 'react';
import { speakingId, voiceLevel } from '@/lib/guideVoice';
import { cn } from '@/lib/utils';
import type { GuidePersonId } from '@/services/voice.service';
import { GuidePerson, type GuideMood } from './GuidePerson';

/** The guide inside rings of light that swell with the voice, turn while waiting and glow red while listening. Decorative. */
export function GuideOrb({ person, mood, className }: { person: GuidePersonId; mood: GuideMood; className?: string }) {
  const speaking = speakingId.use() !== null;
  const orb = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = orb.current;
    if (!speaking || !element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    let level = 0;
    const draw = (now: number) => {
      // Up at once, down softly, as a voice is heard.
      level = Math.max(voiceLevel(now), level * 0.88);
      element.style.setProperty('--level', level.toFixed(3));
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      element.style.setProperty('--level', '0');
    };
  }, [speaking]);
  return (
    <div ref={orb} className={cn('orb', className)} data-state={mood !== 'idle' ? mood : speaking ? 'speaking' : 'idle'} aria-hidden>
      <span className="orb-glow" />
      <span className="orb-ticks" />
      <span className="orb-arc" />
      <span className="orb-arc orb-arc-2" />
      <GuidePerson person={person} mood={mood} className="absolute inset-[17%]" />
    </div>
  );
}
