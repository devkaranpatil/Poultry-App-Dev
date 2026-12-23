import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { SceneCanvas } from '@/components/farm/scene/SceneCanvas';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { useI18n } from '@/context/I18nContext';
import { DEMO_FARM } from '@/lib/demoFarm';
import { partLabelKey, type EditablePart } from '@/lib/sceneEdit';
import { Button } from '../../ui/Button';

/** The sample farm, live on the home page: turn it, tap a part, read what the part does. The page still scrolls over it. */
export default function HomeFarm3D({ onBuilt }: { onBuilt?: () => void }) {
  const { t } = useI18n();
  const [part, setPart] = useState<EditablePart | null>(null);
  const controller = useSceneController({ config: DEMO_FARM, isReady: true, showcase: true, selectedPart: part, onSelectedPartChange: setPart });
  const box = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  // Scrolled away, the farm stops drawing: it would only use up the battery.
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const built = controller.buildStage >= 6;
  useEffect(() => {
    if (built) onBuilt?.();
  }, [built, onBuilt]);
  return (
    <div ref={box} className="absolute inset-0 [&_canvas]:![touch-action:pan-y]" data-testid="home-3d">
      <div className="absolute inset-0 isolate [&_canvas]:brightness-110 [&_canvas]:saturate-150">
        <SceneCanvas controller={controller} resting={!inView} />
      </div>
      <div aria-live="polite" className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
        {part ? (
          <div className="panel-in pointer-events-auto flex max-w-lg items-start gap-2 rounded-2xl border border-border bg-card py-2 pl-4 pr-1 text-copy-16">
            <p className="py-1.5 leading-snug">
              <strong className="font-display text-lg">{t(partLabelKey(part))}.</strong> {t(`design.help.${part}`)}
            </p>
            <Button kind="quiet" shape="icon" className="shrink-0 text-foreground" onClick={() => setPart(null)} aria-label={t('farm3d.close')}>
              <X aria-hidden />
            </Button>
          </div>
        ) : (
          <p className="rounded-full bg-card/95 px-4 py-1.5 text-center text-copy-15 font-semibold">{t('home3.turn')}</p>
        )}
      </div>
    </div>
  );
}
