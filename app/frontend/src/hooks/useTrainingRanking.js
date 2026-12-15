import { useEffect, useState } from 'react';
import { get } from '@/api/client';

export function useTrainingRanking({ trainingId, rounds }) {
  const revisions = JSON.stringify((rounds || []).map(r => [r.id, r.revision]));
  const key = JSON.stringify([trainingId, revisions]), enabled = Boolean(rounds);
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!trainingId || !enabled) return;
    const controller = new AbortController();
    let alive = true;
    get('/trainings/' + trainingId + '/rankings', {}, { signal: controller.signal })
      .then(data => { if (alive) setState({ key, rows: data.rows, error: '' }); })
      .catch(e => { if (alive && e.name !== 'AbortError') setState({ key, rows: [], error: e.message }); });
    return () => { alive = false; controller.abort(); };
  }, [trainingId, key, enabled, attempt]);
  return { rows: state.key === key ? state.rows : [], error: state.key === key ? state.error : '', retry: () => setAttempt(n => n + 1) };
}
