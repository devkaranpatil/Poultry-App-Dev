import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { RayPhotoDialog } from '@/components/farm/RayPhotoDialog';
import { SceneCanvas } from '@/components/farm/scene/SceneCanvas';
import type { ModelPart } from '@/components/farm/scene/PartLabels';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useFarmManager } from '@/hooks/useWork';
import { alertsByHouse } from '@/lib/work';
import { houses, houseFootprints } from '@/lib/shedGroups';
import { houseLabel } from '@/lib/farmLand';
import { fitOnLand } from '@/lib/landFit';
import { piecesOf } from '@/lib/landPieces';
import { canDraw3D } from '@/lib/renderCapability';
import type { FarmLand } from '@/types/land';
import { LandPlan } from '../../ui/LandPlan';
import { LandKey } from './LandKey';
import { ViewWords } from '@/components/farm/scene/ViewWords';
import { photoCamera } from '@/components/farm/scene/landView';
import { useI18n } from '@/context/I18nContext';
import { SECTION_VIEW } from '@/lib/farmSections';
import { isScenePart, type FarmPart } from '@/lib/farmParts';
import { ViewMenu } from './ViewMenu';

const LABELLED: Partial<Record<FarmPart, ModelPart>> = { birds: 'birds', roof: 'roof', feeding: 'feed', water: 'water', size: 'size' };
/** Parts seen best from a place of their own; for the rest the camera stays where the farmer put it. */
const LOOK_AT: Partial<Record<FarmPart, keyof typeof SECTION_VIEW>> = { birds: 'chickens', feeding: 'feed', water: 'water', manure: 'manure' };

type Farm3DProps = { part: FarmPart | null; onOpen: (part: FarmPart | null) => void; tools: ReactNode };

/** The farm in 3D with the View menu. The other buttons over it are given, because they are needed without 3D too. */
export default function Farm3D(props: Farm3DProps) {
  const land = useFarm().modelConfig.land;
  // With land and no 3D, its plan from above stands where the picture would be.
  return land && !canDraw3D() ? <DrawnLand land={land} tools={props.tools} /> : <LiveFarm {...props} />;
}

function DrawnLand({ land, tools }: { land: FarmLand; tools: ReactNode }) {
  const { t } = useI18n();
  const { modelConfig: config, act } = useFarm();
  const fit = useMemo(() => fitOnLand(land, houseFootprints(config)), [land, config]);
  const pieces = useMemo(() => piecesOf(fit, land), [fit, land]);
  return (
    <div className="absolute inset-0">
      {/* Below the money card and the buttons, which lie over this picture too. */}
      <div className="absolute inset-0 overflow-y-auto bg-background px-3 pb-20 pt-32 lg:pt-20">
        <LandPlan
          className="mx-auto max-w-2xl"
          fit={fit}
          pieces={pieces}
          houses={houses(config).map((house) => ({ id: house.id, name: houseLabel(config, house.id, t), birdType: house.birdType }))}
          openHouseId={config.id}
          onOpenHouse={(id) => act([{ action: 'openHouse', to: id }])}
        />
      </div>
      <div className="absolute right-3 top-3 z-10 flex gap-2">{tools}</div>
    </div>
  );
}

function LiveFarm({ part, onOpen, tools }: Farm3DProps) {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  const navigate = useNavigate();
  const { data: work } = useFarmManager();
  const { modelConfig: config, previewing } = farm;
  const alerts = useMemo(() => (work?.alerts.length ? { byHouse: alertsByHouse(work.alerts, houses(config), config.id), onOpen: () => navigate(`${base}/today`) } : undefined), [work, config, navigate, base]);
  const controller = useSceneController({
    config,
    isReady: farm.isModelRenderable,
    onConfigChange: farm.editModel,
    history: farm.history,
    preview: previewing,
    selectedPart: isScenePart(part) ? part : null,
    onSelectedPartChange: onOpen,
  });
  const { goToView, lookAt, land, requestCamera, dragState, isMobile, photoOpen, setPhotoOpen, liveView } = controller;

  // The camera goes to the part that was opened and comes back when it closes. On a phone the panel takes part of the
  // screen, so the view is fitted again to the room it has left.
  const last = useRef<FarmPart | null>(null);
  // Read when the camera moves, and no reason to move it again: a change of view must not cancel a move on its way.
  const scopeNow = useRef(land.scope);
  scopeNow.current = land.scope;
  useEffect(() => {
    if (last.current === part || previewing) return undefined;
    const before = last.current;
    last.current = part;
    const section = part ? LOOK_AT[part] : undefined;
    // The parts about the floor's space and the land are seen in their own views.
    const scope = part === 'space' || part === 'land' ? part : null;
    const move = () => {
      if (scope) lookAt(scope);
      else if (before === 'space' || before === 'land') goToView('auto');
      else if (section) goToView(SECTION_VIEW[section]);
      else if (isMobile && isScenePart(part)) requestCamera({ kind: 'frame', part });
      else if (part === null ? isMobile || LOOK_AT[before!] : (before && LOOK_AT[before]) || scopeNow.current !== 'shed') goToView('auto');
    };
    const timer = window.setTimeout(move, isMobile ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [part, previewing, isMobile, goToView, lookAt, requestCamera]);

  // A number on all the land that is the open house's own goes back to its shed.
  const openHouse = (id: string) => (id === config.id ? lookAt('shed') : farm.act([{ action: 'openHouse', to: id }]));
  const photo = land.photo;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the land is placed anew whenever it changes
  const pieces = useMemo(() => (land.fit && config.land ? piecesOf(land.fit, config.land) : null), [land.fit]);
  // The names stand around the outside of the shed; from inside it they would hang in the air. On a phone the picture
  // is small while a part is open, and the list of parts is right under it.
  const named = !previewing && (part === null || (!isMobile && !LOOK_AT[part]));
  // Looking at all the land, the houses are what there is to tap, whatever part is open.
  const allLand = !previewing && land.scope === 'land';
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0 isolate">
        <SceneCanvas controller={controller} openedPart={part ? LABELLED[part] : null} onOpenPart={named ? (opened) => onOpen(opened === 'feed' ? 'feeding' : opened) : undefined} alerts={named || allLand ? alerts : undefined} onOpenHouse={named || allLand ? openHouse : undefined} />
      </div>
      <div className="absolute right-3 top-3 z-10 flex gap-2">
        {tools}
        <ViewMenu controller={controller} />
      </div>
      <ViewWords land={land} onLook={lookAt} onOpenHouse={openHouse} alerts={alerts} />
      {allLand && pieces ? <LandKey pieces={pieces} phone={land.phone} /> : null}
      {dragState ? (
        <p aria-live="polite" data-testid="drag-readout" className="pointer-events-none absolute left-1/2 top-20 z-10 -translate-x-1/2 rounded-xl bg-foreground px-4 py-2 text-copy-17 font-semibold tabular-nums text-background">
          {dragState.text} <span className="font-normal opacity-80">{t('viewport.dragCancel')}</span>
        </p>
      ) : null}
      {photoOpen ? (
        <RayPhotoDialog view={liveView} bird={config.birdType} onClose={() => setPhotoOpen(false)} frame={photo ? (live, aspect) => photoCamera(photo.box, live, aspect, photo.azimuth) : undefined} />
      ) : null}
    </div>
  );
}
