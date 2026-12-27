import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Camera, Check, Eye, Focus, ZoomIn, ZoomOut } from 'lucide-react';
import { LandscapeChoices } from '@/components/farm/LandscapeChoices';
import { SkyBar } from '@/components/farm/SkyBar';
import { ShortcutList } from '@/components/farm/ViewportTools';
import type { QualityMode, SceneController } from '@/components/farm/scene/useSceneController';
import { useI18n } from '@/context/I18nContext';
import { useSkyWords } from '@/hooks/useSkyWords';
import type { ViewName } from '@/lib/viewportKeys';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';

const QUALITIES: QualityMode[] = ['auto', 'high', 'balanced', 'lite'];

/** Everything about looking, and nothing that changes the farm. A panel and not a menu, because it holds sliders. */
export function ViewMenu({ controller }: { controller: SceneController }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { land, lookAt, config, clock, environment, environmentChoice, chooseEnvironment, goToView, requestCamera, frameSelection, frameLabel, quality, qualityMode, setQualityMode, qualityLabel, helpOpen, setHelpOpen, setPhotoOpen, softwareWebGL, isMobile } = controller;
  const { phase, weather } = useSkyWords(clock);
  const views: Array<[ViewName, string]> = [
    ['auto', 'middle.overview'],
    ['front', 'middle.front'],
    ['side', 'middle.side'],
    ['top', 'middle.top'],
    ['inside', 'middle.inside'],
    ['focus-entry', 'middle.view.entry'],
    config.sideWalls === 'closed-tunnel' ? ['focus-fans', 'middle.view.fans'] : ['focus-walls', 'middle.view.walls'],
    ['focus-feeding', 'middle.view.feeding'],
  ];
  const heading = 'mb-2 text-copy-15 font-semibold text-muted-foreground';
  return (
    // The ? key opens it at the list of keys.
    <Popover.Root
      open={open || helpOpen}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setHelpOpen(false);
      }}
    >
      <Popover.Trigger asChild>
        <Button kind="plain" className="bg-card px-3.5 text-foreground shadow-soft sm:px-5" aria-label={t('farm3d.view')} data-testid="view-menu" data-environment={environment} data-phase={phase} data-weather={weather}>
          <Eye aria-hidden />
          <span className="hidden sm:inline">{t('farm3d.view')}</span>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={8} aria-label={t('farm3d.view')} data-testid="view-panel" className="z-50 max-h-[var(--radix-popover-content-available-height)] w-[min(21rem,calc(100vw-1rem))] space-y-5 overflow-y-auto rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-elevated outline-none">
          <section aria-label={t('viewport.views')}>
            <div className="mb-2 grid grid-cols-2 gap-2">
              {([...(land.fit ? [['land', 'land.view.live.land']] : []), ['space', 'land.view.live.space']] as Array<['land' | 'space', string]>).map(([scope, label]) => (
                <Button
                  key={scope}
                  kind="plain"
                  className="px-2 text-copy-15"
                  data-testid={`view-${scope}`}
                  aria-pressed={land.scope === scope}
                  onClick={() => {
                    lookAt(land.scope === scope ? 'shed' : scope);
                    setOpen(false);
                  }}
                >
                  {land.scope === scope ? <Check aria-hidden /> : null}
                  {t(label)}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {views.map(([view, label]) => (
                <Button key={view} kind="plain" className="px-2 text-copy-15" onClick={() => goToView(view)}>
                  {t(label)}
                </Button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Button kind="plain" className="px-0" onClick={() => requestCamera({ kind: 'zoom', factor: 0.84 })} aria-label={t('viewport.zoomIn')}>
                <ZoomIn aria-hidden />
              </Button>
              <Button kind="plain" className="px-0" onClick={() => requestCamera({ kind: 'zoom', factor: 1.19 })} aria-label={t('viewport.zoomOut')}>
                <ZoomOut aria-hidden />
              </Button>
              <Button kind="plain" className="px-0" onClick={() => frameSelection()} aria-label={frameLabel} data-testid="viewport-frame">
                <Focus aria-hidden />
              </Button>
            </div>
          </section>
          <section>
            <h3 className={heading}>{t('scene.skyBar')}</h3>
            <SkyBar clock={clock} state={config.state} district={config.district} floating={false} />
          </section>
          <section>
            <h3 className={heading}>{t('scene.landscape')}</h3>
            <LandscapeChoices choice={environmentChoice} environment={environment} state={config.state} district={config.district} onChoiceChange={chooseEnvironment} />
          </section>
          <section>
            <h3 className={heading}>{t('middle.quality').replace(/:$/, '')}</h3>
            <Choices compact label={t('middle.quality')} value={qualityMode} options={QUALITIES.map((value) => ({ value, label: qualityLabel[value] }))} onChange={setQualityMode} />
            {/* Ray tracing in shaders is heavy: only where the full-quality view already runs. */}
            {quality === 'high' && !softwareWebGL && !isMobile ? (
              <Button
                kind="plain"
                className="mt-2 w-full"
                data-testid="open-ray-photo"
                onClick={() => {
                  clock.set({ playing: false });
                  setOpen(false);
                  setPhotoOpen(true);
                }}
              >
                <Camera aria-hidden />
                {t('scene.photo.title')}
              </Button>
            ) : null}
          </section>
          <p className="text-copy-14 leading-snug text-muted-foreground">{t('scene.lookOnly')}</p>
          <details open={helpOpen || undefined} className="hidden md:block" data-testid="shortcut-help">
            <summary className="min-h-11 cursor-pointer content-center text-copy-15 font-semibold">{t('viewport.help')}</summary>
            <ShortcutList />
          </details>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
