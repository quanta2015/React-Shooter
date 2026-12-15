import { useCallback, useEffect, useState } from 'react';
import { get } from '@/api/client';
export default function useAnalytics({
  trainingId,
  roundId,
  revision,
  filters
}) {
  const filterKey = JSON.stringify(filters),
    scope = JSON.stringify([trainingId, roundId]),
    key = JSON.stringify([trainingId, roundId, filterKey]),
    [state, setState] = useState({}),
    [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    if (!roundId) return;
    const controller = new AbortController();
    let alive = true;
    setState(s => ({
      ...s,
      key,
      scope,
      analytics: s.scope === scope ? s.analytics : null,
      error: '',
      loading: true
    }));
    get('/rounds/' + roundId + '/analytics', JSON.parse(filterKey), {
      signal: controller.signal
    }).then(analytics => {
      if (alive) setState({
        key,
        scope,
        analytics,
        error: '',
        loading: false
      });
    }).catch(e => {
      if (alive && e.name !== 'AbortError') setState(s => ({
        ...s,
        key,
        error: e.message,
        loading: false
      }));
    });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [key, scope, filterKey, roundId, revision, attempt]);
  return {
    analytics: state.scope === scope ? state.analytics : null,
    error: state.key === key ? state.error : '',
    loading: state.key !== key || state.loading,
    retry
  };
}
