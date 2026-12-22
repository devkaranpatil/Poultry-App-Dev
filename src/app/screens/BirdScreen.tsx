import { useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LogoMark } from '@/components/brand/Logo';
import { APP_NAME } from '@/config/app';
import { useI18n } from '@/context/I18nContext';
import { EMPTY_ANSWERS, birdTypeOf, canLeave, stepsFor, type StartAnswers } from '@/lib/startAnswers';
import type { BirdType } from '@/types/farm';
import { Art } from '../art/Art';
import { RiseText } from '../motion/Reveal';
import { PartPicture } from '../art/PartPicture';
import { MainMenu } from '../shell/MainMenu';
import { useNewLook } from '../theme/useNewLook';
import { Button } from '../ui/Button';
import { Choices } from '../ui/Choices';

/** The first setup question: what to raise. One question, three pictures, and one button on. */
export default function BirdScreen({ home, onDone }: { home: string; onDone: (bird: BirdType) => void }) {
  useNewLook();
  const { t } = useI18n();
  const [answers, setAnswers] = useState<StartAnswers>(EMPTY_ANSWERS);
  const [tried, setTried] = useState(false);
  const steps = stepsFor(answers);
  const ready = canLeave('bird', answers);
  const next = () => {
    const bird = birdTypeOf(answers);
    if (ready && bird) onDone(bird);
    else setTried(true);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background text-copy-17 text-foreground">
      <header className="flex h-16 items-center gap-3 px-3 sm:px-5">
        <Link to={home} aria-label={t('app.goHome', { app: APP_NAME })} className="inline-flex h-12 w-10 items-center">
          <LogoMark className="h-9 w-9" />
        </Link>
        <div className="flex flex-1 items-center justify-center gap-1.5" role="img" aria-label={t('start.progress', { n: 1, total: steps.length })}>
          {steps.map((step, i) => (
            <span key={step} className={`h-2 w-8 rounded-full ${i === 0 ? 'bg-primary' : 'bg-border'}`} />
          ))}
        </div>
        <MainMenu />
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-8 pt-4 sm:pt-10">
        <RiseText as="h1" text={t('start.bird.question')} className="display-text font-display text-4xl sm:text-6xl" />
        <div className="mt-6">
          <Choices
            large
            label={t('start.bird.question')}
            value={answers.goal}
            onChange={(goal) => setAnswers((now) => ({ ...now, goal }))}
            options={[
              { value: 'eggs', label: t('start.bird.eggs'), hint: t('start.bird.eggsHint'), picture: <Art name="hen-layer" sizes="(min-width: 640px) 260px, 112px" eager /> },
              { value: 'meat', label: t('start.bird.meat'), hint: t('start.bird.meatHint'), picture: <Art name="hen-broiler" sizes="(min-width: 640px) 260px, 112px" eager /> },
              { value: 'desi', label: t('start.bird.desi'), hint: t('start.bird.desiHint'), picture: <Art name="hen-desi" sizes="(min-width: 640px) 260px, 112px" eager /> },
            ]}
          />
        </div>
        {answers.goal === 'eggs' ? (
          <section className="panel-in mt-8 max-w-md">
            <h2 className="mb-3 font-display text-2xl font-bold">{t('start.bird.housingQuestion')}</h2>
            <Choices
              label={t('start.bird.housingQuestion')}
              value={answers.layerHousing}
              onChange={(layerHousing) => setAnswers((now) => ({ ...now, layerHousing }))}
              options={[
                { value: 'cage', label: t('start.bird.cage'), picture: <PartPicture part="birds" value="layer-cage" /> },
                { value: 'floor', label: t('start.bird.floor'), picture: <PartPicture part="birds" value="layer-floor" /> },
              ]}
            />
          </section>
        ) : null}
      </main>

      <footer className="sticky bottom-0 border-t border-border bg-background">
        <div className="mx-auto max-w-4xl px-4 py-3">
          {tried && !ready ? (
            <p role="alert" className="mb-2 font-semibold text-destructive">
              {t('start.error.choose')}
            </p>
          ) : null}
          <div className="flex gap-3">
            <Button kind="plain" asChild>
              <Link to={home}>
                <ArrowLeft aria-hidden />
                {t('start.back')}
              </Link>
            </Button>
            <Button className="flex-1 sm:ml-auto sm:max-w-xs" onClick={next}>
              {t('start.next')}
              <ArrowRight aria-hidden />
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
