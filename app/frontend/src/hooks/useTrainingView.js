import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { get } from "@/api/client";
import { useTrainingSnapshot } from "./useTrainingSnapshot";
export function useTrainingView() {
  const [params, setParams] = useSearchParams(),
    [trainings, setTrainings] = useState([]),
    [error, setError] = useState("");
  const trainingId = params.get("trainingId") || trainings[0]?.id,
    roundId = params.get("roundId") || trainingId,
    groupId = params.get("groupId");
  const {
    snapshot: data,
    connection,
    error: streamError,
    refresh
  } = useTrainingSnapshot({ trainingId, roundId, groupId });
  const select = useCallback(
    (values) =>
      setParams((old) => {
        const next = new URLSearchParams(old);
        for (const [k, v] of Object.entries(values))
          if (v) next.set(k, v);
          else next.delete(k);
        return next;
      }),
    [setParams]
  );
  const loadList = useCallback(async () => {
    const d = await get("/trainings");
    setTrainings(d.rows);
  }, []);
  useEffect(() => {
    loadList().catch((e) => setError(e.message));
  }, [loadList]);
  return {
    trainings,
    trainingId,
    roundId,
    groupId,
    data,
    connection,
    error: error || streamError,
    setError,
    refresh,
    loadList,
    select
  };
}
