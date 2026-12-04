import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AuthModal } from '@/components/auth/AuthModal';
import { useAuth } from '@/context/AuthContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { clearGuestFarm, loadGuestFarm, numbersOnly } from '@/lib/guestFarm';

/** "Save to my account" on the guest farm (spec section 6): the farm, its prices and loan terms move to /farm. */
export function SaveToAccount() {
  const { t } = useI18n();
  const farm = useFarm();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('signup');

  const save = () => {
    // A change still waiting would be stamped after the hand-off and make it look stale.
    farm.flushSave();
    // The guest farm's stamp now: /farm compares it with the stamp then, so an edit after this makes the hand-off stale.
    saveEstimateHandoff(farm.config, numbersOnly(farm.assumptions), Date.now(), farm.loanTerms.loanSharePct, farm.loanTerms, loadGuestFarm()?.updatedAt);
    if (isAuthenticated) {
      clearGuestFarm();
      navigate('/farm');
    } else {
      // The guest farm stays until /farm takes the hand-off, so closing the box loses nothing.
      setOpen(true);
    }
  };

  return (
    <>
      <Button type="button" size="sm" className="h-11 min-w-11" onClick={save} disabled={!farm.isModelRenderable} aria-label={t('farm.saveToAccount')}>
        <Save className="h-4 w-4" />
        <span className="hidden min-[420px]:inline">{t('farm.saveToAccount')}</span>
      </Button>
      <AuthModal open={open} mode={mode} onOpenChange={setOpen} onModeChange={setMode} redirectTo="/farm" />
    </>
  );
}
