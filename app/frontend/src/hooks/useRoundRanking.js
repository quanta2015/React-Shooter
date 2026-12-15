import { useCallback, useEffect, useState } from 'react';
import { get } from '@/api/client';
export function useRoundRanking({
  trainingId,
  roundId,
  revision,
  enabled = true
}) {
  const key = JSON.stringify([trainingId, roundId]),
    [state, setState] = useState({}),
    [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    if (!enabled || !roundId) return;
    const controller = new AbortController();
    let alive = true;
    setState(s => ({
      ...s,
      key,
      ranking: s.key === key ? s.ranking : null,
      loading: true,
      error: ''
    }));
    get('/rounds/' + roundId + '/rankings', {}, {
      signal: controller.signal
    }).then(r => {
      if (alive) setState({
        key,
        ranking: r,
        loading: false,
        error: ''
      });
    }).catch(e => {
      if (alive && e.name !== 'AbortError') setState(s => ({
        ...s,
        key,
        loading: false,
        error: e.message
      }));
    });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [key, roundId, revision, enabled, attempt]);
  return {
    ranking: enabled && state.key === key ? state.ranking : null,
    loading: enabled && (state.key !== key || state.loading),
    error: state.key === key ? state.error : '',
    retry
  };
}
