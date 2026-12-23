import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { SAVED_FARMS_KEY } from '@/hooks/useMyFarms';
import { loadOpenFarm, saveOpenFarm } from '@/lib/openFarm';
import { updateConfigurationDetails, type SavedConfiguration } from '@/services/configuration.service';

/** A farm's name and the farmer's own description of it. */
export function FarmDetailsDialog({ farm, onClose }: { farm: SavedConfiguration; onClose: () => void }) {
  const { t } = useI18n();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState(farm.name);
  const [description, setDescription] = useState(farm.description);
  const save = useMutation({
    mutationFn: () => updateConfigurationDetails(token!, farm.id, { name: name.trim(), description: description.trim() }),
    onSuccess: (renamed) => {
      // The new name is this device's own change, not one made somewhere else.
      const open = loadOpenFarm();
      if (open?.id === farm.id) saveOpenFarm({ ...open, name: renamed.name, updatedAt: renamed.updatedAt });
      void queryClient.invalidateQueries({ queryKey: SAVED_FARMS_KEY });
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('farms.editTitle')}</DialogTitle>
          <DialogDescription>{t('farms.editHint')}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) save.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="farm-name">{t('app.configName')}</Label>
            <Input id="farm-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="farm-description">{t('farms.description')}</Label>
            <Textarea id="farm-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={4} placeholder={t('farms.descriptionExample')} />
          </div>
          {save.isError ? <p role="alert" className="text-sm text-destructive">{t('farms.saveFailed')}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={save.isPending || !name.trim()}>{save.isPending ? t('app.saving') : t('farms.save')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
