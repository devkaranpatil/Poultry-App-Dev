import { clearDraft } from '@/lib/configPersistence';
import { clearOpenFarm, loadOpenFarm, newId, saveOpenFarm, type OpenFarm } from '@/lib/openFarm';
import { ConfigurationError, addFarm, saveFarmDesign, trackSave, type SavedConfiguration } from '@/services/configuration.service';

export type PushResult = { outcome: 'saved'; id: string; updatedAt: string } | { outcome: 'conflict' } | { outcome: 'failed' };

const saved = (farm: SavedConfiguration): PushResult => ({ outcome: 'saved', id: farm.id, updatedAt: farm.updatedAt });

/** Sends one farm to the account: a new one is added, one already there is updated by its id. Never throws. */
export async function pushFarm(token: string, farm: OpenFarm): Promise<PushResult> {
  const design = { config: farm.config, assumptions: farm.assumptions, loanTerms: farm.loanTerms };
  try {
    if (farm.onServer) {
      try {
        return saved(await saveFarmDesign(token, farm.id, design, farm.updatedAt));
      } catch (error) {
        const status = error instanceof ConfigurationError ? error.status : 0;
        if (status === 409) return { outcome: 'conflict' };
        // Deleted somewhere else while the farmer was still working on it: it is kept, as a new farm.
        if (status !== 404) throw error;
        return saved(await addFarm(token, { id: newId(), name: farm.name, ...design }));
      }
    }
    return saved(await addFarm(token, { id: farm.id, name: farm.name, ...design }));
  } catch {
    return { outcome: 'failed' };
  }
}

/** Like pushFarm, for a farm the farmer has left: one changed elsewhere too is kept beside it, as a new farm. */
async function pushLeft(token: string, farm: OpenFarm): Promise<PushResult> {
  const result = await pushFarm(token, farm);
  return result.outcome === 'conflict' ? pushFarm(token, { ...farm, id: newId(), onServer: false, updatedAt: null }) : result;
}

const RETRY_AFTER_MS = 15_000;

/** Another farm is taking this one's place right now: its unsaved changes are sent in the background until they arrive. */
export function sendLeftover(token: string | null, owner: string | null): void {
  const farm = loadOpenFarm();
  if (!farm?.dirty || !token || !owner || farm.owner !== owner) return;
  const attempt = async () => {
    const result = await trackSave(pushLeft(token, farm));
    if (result.outcome !== 'saved') setTimeout(() => void attempt(), RETRY_AFTER_MS);
  };
  void attempt();
}

/**
 * Saves changes an earlier visit could not, before another farm takes this one's place on the device. False when they
 * are still only here.
 */
export async function pushLeftover(token: string | null, owner: string | null): Promise<boolean> {
  const farm = loadOpenFarm();
  if (!farm?.dirty || !token || !owner || farm.owner !== owner) return true;
  const result = await trackSave(pushLeft(token, farm));
  if (result.outcome !== 'saved') return false;
  const now = loadOpenFarm();
  if (now?.id === farm.id) saveOpenFarm({ ...now, id: result.id, onServer: true, updatedAt: result.updatedAt, dirty: false });
  return true;
}

/** Leaves nothing open on the device. */
export function closeOpenFarm(): void {
  clearOpenFarm();
  clearDraft();
}
