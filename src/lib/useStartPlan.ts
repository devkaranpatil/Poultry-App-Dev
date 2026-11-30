import { useEffect, useMemo, useState } from 'react';
import { loadStartAnswers, saveStartAnswers, toPlanRequest, type StartAnswers } from '@/lib/startAnswers';
import { RequestError, planFarm } from '@/services/calculation.service';
import type { PlanRequest, PlanResponse } from '@/types/plan';

export type StartPlanStatus = { kind: 'loading' } | { kind: 'error'; invalid: boolean } | { kind: 'done'; data: PlanResponse };

/** The saved setup answers and the planner's answer to them, shared by the result page and the farm sections. */
export function useStartPlan(): {
  answers: StartAnswers | null;
  request: PlanRequest | null;
  status: StartPlanStatus;
  retry: () => void;
  update: (patch: Partial<StartAnswers>) => void;
} {
  const [answers, setAnswers] = useState<StartAnswers | null>(() => loadStartAnswers());
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<StartPlanStatus>({ kind: 'loading' });
  const request = useMemo(() => (answers ? toPlanRequest(answers) : null), [answers]);
  const requestKey = request ? JSON.stringify(request) : null;

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    setStatus({ kind: 'loading' });
    planFarm(request, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setStatus({ kind: 'done', data });
      })
      .catch((error: Error) => {
        if (controller.signal.aborted || error.name === 'AbortError') return;
        // A 400 or 422 means the answers themselves were refused: retrying cannot help, so the page sends them back.
        // Other 4xx (a 429 rate limit, say) are not about the answers, so they keep "Try again".
        const invalid = error instanceof RequestError && (error.status === 400 || error.status === 422);
        setStatus({ kind: 'error', invalid });
      });
    return () => controller.abort();
    // requestKey stands for request: a new object with the same answers must not re-run the planner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, attempt]);

  const update = (patch: Partial<StartAnswers>) => {
    if (!answers) return;
    const next = { ...answers, ...patch };
    saveStartAnswers(next);
    setAnswers(next);
  };

  return { answers, request, status, retry: () => setAttempt((n) => n + 1), update };
}
