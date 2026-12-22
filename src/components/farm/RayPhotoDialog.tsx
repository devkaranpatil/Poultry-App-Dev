import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useI18n } from '@/context/I18nContext';
import type { BirdType } from '@/types/farm';

export interface LiveView {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
}

/** Hands the running scene and camera to the dialog outside the canvas. */
export function LiveViewRegistrar({ view }: { view: MutableRefObject<LiveView | null> }) {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    view.current = camera instanceof THREE.PerspectiveCamera ? { scene, camera } : null;
    return () => {
      view.current = null;
    };
  }, [scene, camera, view]);
  return null;
}

/** Samples in a finished picture. A slow view stops at the time limit instead, once it has enough to smooth. */
const SAMPLES = 160;
const ENOUGH = 24;
const LIMIT_MS = 45_000;

type Stage = 'preparing' | 'drawing' | 'done' | 'failed';

/** The ray-traced photo of the present view: it clears as it is drawn, and can be saved at any time. */
export function RayPhotoDialog({ view, bird, onClose }: { view: MutableRefObject<LiveView | null>; bird: BirdType; onClose: () => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage>('preparing');
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    let frame = 0;
    let stopped = false;
    const closing = new AbortController();
    let photo: import('./scene/rayPhoto').RayPhoto | null = null;
    const start = async () => {
      try {
        const { startRayPhoto } = await import('./scene/rayPhoto');
        // Let the dialog paint first: copying the scene holds the page for a moment.
        await new Promise((resolve) => window.setTimeout(resolve, 60));
        if (stopped || !canvas.current || !view.current) return;
        const ready = await startRayPhoto(canvas.current, view.current.scene, view.current.camera, bird, closing.signal);
        if (stopped) {
          ready.dispose();
          return;
        }
        photo = ready;
        const began = performance.now();
        const tick = () => {
          if (stopped || !photo) return;
          try {
            const samples = photo.step();
            const spent = (performance.now() - began) / LIMIT_MS;
            const share = Math.max(samples / SAMPLES, Math.min(spent, samples / ENOUGH));
            const finished = share >= 1 && photo.present();
            setStage(finished ? 'done' : 'drawing');
            setPercent(Math.min(100, Math.floor(share * 100)));
            if (!finished) frame = requestAnimationFrame(tick);
          } catch (error) {
            console.warn('Ray-traced photo stopped:', error);
            setStage('failed');
          }
        };
        tick();
      } catch (error) {
        if (stopped) return;
        console.warn('Ray-traced photo could not start:', error);
        setStage('failed');
      }
    };
    void start();
    return () => {
      stopped = true;
      closing.abort();
      cancelAnimationFrame(frame);
      photo?.dispose();
    };
  }, [view, bird]);

  const save = () =>
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'kukkut-shed.png';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');

  const status = stage === 'drawing' ? t('scene.photo.drawing', { percent }) : t(`scene.photo.${stage}`);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl gap-3 p-4" data-testid="ray-photo" data-stage={stage}>
        <DialogTitle>{t('scene.photo.title')}</DialogTitle>
        <DialogDescription>{t('scene.photo.about')}</DialogDescription>
        <canvas ref={canvas} width={1120} height={630} className="aspect-video w-full rounded-lg bg-muted" role="img" aria-label={t('scene.photo.title')} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground" role="status">{status}</p>
          <Button type="button" onClick={save} disabled={stage === 'preparing' || stage === 'failed'}>
            <Download className="mr-2 h-4 w-4" />
            {t('scene.photo.save')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
