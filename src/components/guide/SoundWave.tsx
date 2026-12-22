import { useEffect, useRef } from 'react';
import { speakingId, voiceBands } from '@/lib/guideVoice';
import { cn } from '@/lib/utils';

/** The sound bar: it moves with the guide's voice, breathes while listening and lies flat when all is quiet. Decorative. */
export function SoundWave({ listening = false, thinking = false, count = 32, className }: { listening?: boolean; thinking?: boolean; count?: number; className?: string }) {
  const speaking = speakingId.use() !== null;
  const box = useRef<HTMLDivElement>(null);
  const state = listening ? 'listening' : thinking ? 'thinking' : speaking ? 'speaking' : 'idle';
  useEffect(() => {
    const bars = Array.from(box.current?.children ?? []) as HTMLElement[];
    if (state === 'idle' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const level = new Array<number>(count).fill(0);
    let frame = 0;
    const draw = (now: number) => {
      const heard = state === 'speaking' ? voiceBands(count, now) : null;
      bars.forEach((bar, at) => {
        const middle = 1 - Math.abs(at - (count - 1) / 2) / count;
        const to = heard
          ? heard[at]
          : state === 'listening'
            ? middle * (0.3 + 0.45 * Math.abs(Math.sin(now / 260 + at * 0.55) * Math.sin(now / 610 + at * 0.21)))
            : 0.12 + 0.5 * Math.max(0, Math.cos(now / 170 - at * 0.38)) ** 6;
        // Up at once, down softly.
        level[at] = Math.max(to, level[at] * 0.86);
        bar.style.transform = `scaleY(${Math.max(0.08, level[at]).toFixed(3)})`;
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      bars.forEach((bar) => (bar.style.transform = ''));
    };
  }, [state, count]);
  return (
    <div ref={box} data-state={state} data-testid="sound-wave" aria-hidden className={cn('sound-wave', className)}>
      {Array.from({ length: count }, (_, at) => (
        <i key={at} />
      ))}
    </div>
  );
}
