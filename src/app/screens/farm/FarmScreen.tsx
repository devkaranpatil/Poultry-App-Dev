import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { isSectionId } from '@/components/farm/sections/sectionContent';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { partForSection, sectionForPart, type FarmPart } from '@/lib/farmParts';
import { WelcomeNote } from '@/pages/farm/WelcomeNote';
import { ShedScene } from '../../art/ShedScene';
import { FarmControls } from './FarmControls';
import { FarmStart } from './FarmStart';
import { FarmWarnings } from './FarmWarnings';
import { MoneyCard } from './MoneyCard';
import { PartPanel } from './PartPanel';
import { RenumberNote } from './RenumberNote';
import { SidePanel } from './SidePanel';
import { UndoButtons } from './UndoButtons';
import { useGuideCorner } from './useGuideCorner';
import { useRenumbered } from './useRenumbered';

const Farm3D = lazy(() => import('./Farm3D'));

/** Which part is open. The address says it, so links, the guide and the Back button open the same things as a tap. */
function useOpenPart(): [FarmPart | null, (part: FarmPart | null) => void] {
  const { param } = useParams();
  const { state, key } = useLocation();
  // This screen opened the part on top of the bare farm, so closing it is one step back.
  const steppedIn = state?.partOpened === true;
  const base = useFarmBase();
  const navigate = useNavigate();
  // Several parts share the address of the shed: the guide says which one it opens.
  const asked = param === 'sheds' ? (state?.part as FarmPart | undefined) : undefined;
  const [shedPart, setShedPart] = useState<FarmPart>(asked ?? 'size');
  useEffect(() => {
    if (asked) setShedPart(asked);
  }, [asked, key]);
  const open = param === 'sheds' ? shedPart : isSectionId(param) ? partForSection(param) : null;
  const setOpen = useCallback(
    (part: FarmPart | null) => {
      if (part === open) return;
      const section = part && sectionForPart(part);
      if (part && section === 'sheds') setShedPart(part);
      if (section === (param ?? null)) return;
      if (!section) {
        if (steppedIn) navigate(-1);
        else navigate(base, { replace: true });
        return;
      }
      // Going from part to part is one step back, not one for each.
      navigate(`${base}/${section}`, { replace: open !== null, state: { partOpened: open === null || steppedIn } });
    },
    [open, param, base, navigate, steppedIn]
  );
  return [open, setOpen];
}

/** The farm: the shed fills the screen, the money stays in sight, and one part at a time opens beside or under it. */
export default function FarmScreen() {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  const [part, setPart] = useOpenPart();
  const renumbered = useRenumbered();
  const note = <RenumberNote ids={renumbered.ids} from={renumbered.from} onClose={renumbered.close} className={part ? 'sticky -top-3 z-10 bg-card' : 'shrink-0'} />;
  const picture = useRef<HTMLElement>(null);
  useGuideCorner(picture);
  const { length, width, ridgeHeight, shedCount } = farm.modelConfig;

  const close = () => {
    setPart(null);
    // Back to where the keyboard was.
    document.getElementById(`part-${part}`)?.focus({ preventScroll: true });
  };
  const still = (
    <>
      <ShedScene label={t('home3.drawing')} className="absolute inset-0 h-full w-full" />
      <div className="absolute right-3 top-3 z-10 flex gap-2">
        <UndoButtons />
      </div>
    </>
  );

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <h1 className="sr-only">{t('farm.tab.farm')}</h1>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <section ref={picture} aria-label={t('app.tab3d')} data-testid="farm-picture" data-size={`${length}x${width}x${ridgeHeight}`} className="relative min-h-0 flex-1 overflow-hidden bg-daylight">
          {farm.isModelRenderable && !farm.isUnsized ? (
            <ErrorBoundary fallback={() => still}>
              <Suspense fallback={still}>
                <Farm3D part={part} onOpen={setPart} tools={<UndoButtons />} />
              </Suspense>
            </ErrorBoundary>
          ) : (
            still
          )}
          <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[calc(100%-12.25rem)] [&>*]:pointer-events-auto">
            <MoneyCard payPath={`${base}/pay`} small={part !== null} />
          </div>
          {shedCount > 1 ? (
            <p data-testid="sheds-like-this" className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full bg-card px-3.5 py-1.5 text-copy-15 font-semibold shadow-soft">
              {t('farm3d.shedsLike', { count: shedCount })}
            </p>
          ) : null}
        </section>
        {/* With no part open, a change by the guide is told under the picture, never over it. */}
        {part ? null : note}
        <FarmWarnings open={part} onOpen={setPart} />
        <FarmControls open={part} onOpen={setPart} />
      </div>
      {part ? (
        <PartPanel key={part} part={part} onOpen={setPart} onClose={close} note={note} />
      ) : !farm.isVisualizerReady ? (
        <SidePanel>
          <FarmStart part={null} onOpen={setPart} />
        </SidePanel>
      ) : farm.welcome ? (
        <SidePanel>
          <WelcomeNote />
        </SidePanel>
      ) : null}
    </div>
  );
}
