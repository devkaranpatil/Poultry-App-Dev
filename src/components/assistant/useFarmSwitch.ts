import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import type { FarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmAutosave } from '@/hooks/useFarmAutosave';
import { readReply } from '@/lib/spokenAnswers';
import { farmAsked, farmsNamed, wantsAnotherFarm } from '@/lib/spokenFarms';
import { listConfigurations, type SavedConfiguration } from '@/services/configuration.service';
import type { GuideCommand, OpenQuestion } from './orders';

/**
 * "Start another farm" and "open my Nagpur farm". The open farm is saved first, and the farmer stays on it when that
 * fails. Nothing here deletes a farm. Returns what to do, or null when the words ask for something else.
 */
export function useFarmSwitch({ base, autosave }: { base: FarmBase; autosave: FarmAutosave }): (said: string) => GuideCommand | null {
  const { t } = useI18n();
  const { isAuthenticated, token } = useAuth();
  const navigate = useNavigate();

  /** Goes to another page once this farm is in the account. The demo and a farm kept on the device have nothing to save. */
  const leaveFor = (path: string): GuideCommand => async ({ tell, signal }) => {
    const problem = base === '/farm' ? await autosave.finish() : null;
    if (signal.aborted) return;
    if (problem) return tell(`${t(problem === 'conflict' ? 'order.saveConflict' : 'order.saveFailed')} ${t('farms.stay')}`);
    navigate(path);
  };

  const needsAccount = (from: string): GuideCommand => ({ ask }) => {
    const signUp = { id: 'sign-up', label: t('demo.signup'), actions: [], run: () => navigate('/signup', { state: { from } }) };
    ask({
      id: 'account',
      local: true,
      text: [t('farms.needAccount'), base === '/start/farm' ? t('farms.staysHere') : ''].filter(Boolean).join(' '),
      choices: [signUp, { id: 'no', label: t('order.leaveIt'), actions: [] }],
      read: (said) => (readReply(said) === 'yes' ? signUp : null),
    });
  };

  const open = (name: string): GuideCommand => async (guide) => {
    const { tell, ask, signal } = guide;
    let farms: SavedConfiguration[];
    try {
      farms = await listConfigurations(token!);
    } catch {
      if (!signal.aborted) tell(t('farm.openFailed'));
      return;
    }
    if (signal.aborted) return;
    const here = base === '/farm' ? autosave.savedId() : null;
    const others = farms.filter((farm) => farm.id !== here);
    const fitting = name ? farmsNamed(farms, name) : others;
    if (fitting.length === 1 && fitting[0].id === here) return tell(t('farms.already', { name: fitting[0].name }));
    const fits = fitting.filter((farm) => farm.id !== here);
    // A name that fits this farm too is not enough to leave it.
    if (name && fits.length === 1 && fitting.length === 1) return leaveFor(`/farm/open/${fits[0].id}`)(guide);
    if (others.length === 0) return tell(t(here ? 'farms.onlyThis' : 'farms.none'));
    const offered = fits.length > 0 ? fits : others;
    const choices = offered.map((farm) => ({ id: farm.id, label: farm.name, actions: [], run: leaveFor(`/farm/open/${farm.id}`) }));
    const question: OpenQuestion = {
      id: 'which-farm',
      local: true,
      text: name && fits.length === 0 ? t('farms.notFound', { name }) : t('farms.which'),
      choices,
      read: (said) => {
        const named = farmsNamed(offered, farmAsked(said) || said);
        return named.length === 1 ? choices.find((choice) => choice.id === named[0].id)! : null;
      },
    };
    ask(question);
  };

  return (said) => {
    if (wantsAnotherFarm(said)) return isAuthenticated ? leaveFor('/start') : needsAccount('/start');
    const name = farmAsked(said);
    if (name === null) return null;
    return isAuthenticated ? open(name) : needsAccount('/dashboard');
  };
}
