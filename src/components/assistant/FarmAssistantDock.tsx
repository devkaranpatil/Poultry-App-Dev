import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { GuideDock } from '@/components/guide/GuideDock';
import { useAuth } from '@/context/AuthContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { newVisit, useFarmAssistant } from './useFarmAssistant';

/** The guide on every farm screen, which can change this farm. */
export function FarmAssistantDock() {
  const { t } = useI18n();
  const { isAuthenticated } = useAuth();
  const farm = useFarm();
  const { pathname } = useLocation();
  // Offers made for another farm, or before this one was opened again, can only be read.
  const [key] = useState(newVisit);
  const state = useFarmAssistant({
    farm: { key, config: farm.config, assumptions: farm.assumptions, loanTerms: farm.loanTerms },
    onTake: (next) => farm.takeDesign({ config: next.config, assumptions: { ...defaultPoultryAssumptions(next.config.birdType, next.config.farmingModel, next.config.state), ...next.assumptions }, loanTerms: next.loanTerms }),
    ai: farm.ai,
    canAskAdvisor: isAuthenticated && farm.ai.status?.enabled === true,
  });

  // Nothing to bargain over until the farm has figures.
  if (!farm.isVisualizerReady) return null;
  // The money screens keep Back and Next at the bottom of a phone; the button stands above them.
  return <GuideDock state={state} label={t('assist.open')} greeting={t('assist.hello')} raised={pathname.includes('/money/')} />;
}
