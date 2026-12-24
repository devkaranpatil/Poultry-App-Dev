import { useCallback, useEffect, useRef, useState } from 'react';
import { clearOpenFarm, loadOpenFarm, newId, ownLoan, ownPrices, saveOpenFarm, type OpenFarm } from '@/lib/openFarm';
import { pushFarm } from '@/lib/farmSync';
import type { LoanTerms } from '@/lib/loan';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import { trackSave } from '@/services/configuration.service';
import type { FarmConfig } from '@/types/farm';

const SAVE_AFTER_MS = 1200;
const RETRY_AFTER_MS = 15_000;

/** null: nothing to say (not signed in, or a new farm that is not complete yet). */
export type SaveStatus = 'saving' | 'saved' | 'failed' | 'conflict' | null;

export interface FarmAutosave {
  status: SaveStatus;
  /** After a conflict: keep this device's farm too, as a new one. */
  keepMine: () => void;
  /** Saves now what is still waiting, before the farm is left. What stands in the way, or null when nothing is lost by leaving. */
  finish: () => Promise<'failed' | 'conflict' | null>;
  /** The farm's id in the account, once it is there. */
  savedId: () => string | null;
}

/**
 * Saves the open farm to the farmer's account by itself: a new farm once it is complete and they have chosen or
 * changed it, an existing one a moment after each change. Saves run one at a time and are tried again when they fail.
 */
export function useFarmAutosave({ on, token, owner, ready, name, config, assumptions, loanTerms, record, saveNow }: {
  on: boolean;
  token: string | null;
  owner: string | null;
  /** The farm has every size and a place, so its figures can be worked out. */
  ready: boolean;
  /** What a new farm is called until the farmer renames it. */
  name: string;
  config: FarmConfig;
  assumptions: PoultryAssumptions;
  loanTerms: LoanTerms;
  /** The farm as it was left on this device; null for a new one. */
  record: OpenFarm | null;
  /** The farmer chose this farm, so it is saved without waiting for a change. */
  saveNow: boolean;
}): FarmAutosave {
  const design = { config, assumptions: ownPrices(config, assumptions), loanTerms: ownLoan(config, loanTerms) };
  const key = JSON.stringify(design);
  const farm = useRef<OpenFarm>(record ?? { id: newId(), owner, onServer: false, updatedAt: null, dirty: false, name, ...design });
  /** The design the account has, or the untouched one a new farm started from. */
  const savedKey = useRef<string | null>(saveNow || record?.dirty ? null : key);
  const now = useRef({ design, key, token, name, ready });
  /** It has a name of its own, which the farmer may have chosen; until then the name follows the bird and place. */
  const named = useRef(record?.onServer ?? false);
  // Someone else's farm, left on this device, is never saved into this account.
  const allowed = on && (!farm.current.owner || !owner || farm.current.owner === owner);
  const running = useRef<Promise<void> | null>(null);
  now.current = { design, key, token: allowed ? token : null, name, ready };
  const stopped = useRef(false);
  const [status, setStatus] = useState<SaveStatus>(record?.onServer && !record.dirty ? 'saved' : null);

  /** Writes the record, unless another farm has been opened on this device since. */
  const remember = useCallback(() => {
    const stored = loadOpenFarm();
    if (!stored || stored.id === farm.current.id) saveOpenFarm(farm.current);
  }, []);

  const save = useCallback((): Promise<void> => {
    if (running.current) return running.current;
    const run = async () => {
      while (now.current.token && now.current.ready && !stopped.current && now.current.key !== savedKey.current) {
        const sent = now.current;
        const before = farm.current.id;
        farm.current = { ...farm.current, ...sent.design, name: named.current ? farm.current.name : sent.name };
        setStatus('saving');
        const result = await pushFarm(sent.token!, farm.current);
        if (result.outcome === 'conflict') stopped.current = true;
        if (result.outcome !== 'saved') {
          setStatus(result.outcome);
          return;
        }
        savedKey.current = sent.key;
        named.current = true;
        const mine = loadOpenFarm()?.id === before;
        farm.current = { ...farm.current, id: result.id, onServer: true, updatedAt: result.updatedAt, dirty: now.current.key !== sent.key };
        if (mine) saveOpenFarm(farm.current);
        setStatus('saved');
      }
    };
    running.current = trackSave(run().finally(() => { running.current = null; }));
    return running.current;
  }, []);

  // Opening a farm makes it the one this device has open.
  const opened = useRef(false);
  useEffect(() => {
    if (!allowed) return;
    const changed = key !== savedKey.current;
    farm.current = { ...farm.current, owner: farm.current.owner ?? owner, ...now.current.design, dirty: changed && (ready || farm.current.onServer) };
    if (!opened.current) {
      opened.current = true;
      saveOpenFarm(farm.current);
    } else remember();
    if (!changed || !ready || !token || stopped.current) return;
    const timer = window.setTimeout(() => void save(), saveNow && !farm.current.onServer ? 0 : SAVE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [allowed, key, ready, token, owner, save, remember, saveNow]);

  useEffect(() => {
    if (status !== 'failed') return;
    const retry = () => void save();
    const timer = window.setTimeout(retry, RETRY_AFTER_MS);
    window.addEventListener('online', retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
    };
  }, [status, save]);

  // A change still waiting is sent when the farm closes or the page is hidden.
  useEffect(() => {
    if (!allowed) return;
    const flush = () => void save();
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [allowed, save]);

  const keepMine = useCallback(() => {
    clearOpenFarm();
    farm.current = { ...farm.current, id: newId(), onServer: false, updatedAt: null, dirty: true };
    saveOpenFarm(farm.current);
    savedKey.current = null;
    stopped.current = false;
    void save();
  }, [save]);

  const finish = useCallback(async () => {
    await save();
    // An unfinished farm has nothing to save yet, and an untouched one nothing to lose.
    if (now.current.key === savedKey.current || !now.current.ready) return null;
    return stopped.current ? 'conflict' : 'failed';
  }, [save]);

  const savedId = useCallback(() => (farm.current.onServer ? farm.current.id : null), []);

  return { status: allowed && token ? status : null, keepMine, finish, savedId };
}
