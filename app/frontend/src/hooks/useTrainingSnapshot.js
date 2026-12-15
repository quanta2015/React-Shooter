import { useState, useEffect, useRef, useCallback } from "react";
import { snapshot as fetchSnapshot } from "@/api/training";
import token from "@/util/token";
export function useTrainingSnapshot({ trainingId, roundId, groupId }) {
  const [snapshot, setSnapshot] = useState(null),
    [connection, setConnection] = useState("connecting"),
    [error, setError] = useState(""),
    refreshRef = useRef(async () => {});
  useEffect(() => {
    let alive = true,
      requestNo = 0,
      version = -1,
      scheduled,
      retryTimer,
      requestController;
    const streamController = new AbortController();
    setSnapshot(null);
    setError("");
    setConnection("connecting");
    const load = async () => {
      if (!trainingId) return;
      const current = ++requestNo;
      requestController?.abort();
      requestController = new AbortController();
      try {
        const data = await fetchSnapshot(
          trainingId,
          { roundId, groupId },
          { signal: requestController.signal }
        );
        if (alive && current === requestNo && data.revision >= version) {
          version = data.revision;
          setSnapshot(data);
          setError("");
        }
        return data;
      } catch (e) {
        if (e.name !== "AbortError" && alive) setError(e.message);
      }
    };
    refreshRef.current = load;
    const schedule = () => {
      clearTimeout(scheduled);
      scheduled = setTimeout(load, 150);
    };
    async function connect() {
      if (!alive || !trainingId) return;
      setConnection("connecting");
      try {
        await load();
        const response = await fetch("/api/events", {
          headers: { Authorization: "Bearer " + token.get() },
          signal: streamController.signal
        });
        if ([401, 403].includes(response.status)) {
          token.clear();
          window.dispatchEvent(new Event("auth-invalid"));
          return;
        }
        if (!response.ok) throw Error("实时连接暂不可用");
        setConnection("online");
        await load();
        const reader = response.body.getReader(),
          decoder = new TextDecoder();
        let text = "";
        while (alive) {
          const { value, done } = await reader.read();
          if (done) throw Error("实时连接已断开");
          text += decoder.decode(value, { stream: true });
          text = text.replace(/\r\n/g, "\n");
          let boundary;
          while ((boundary = text.indexOf("\n\n")) >= 0) {
            const event = text.slice(0, boundary);
            text = text.slice(boundary + 2);
            if (event.includes("event: snapshot-required")) schedule();
          }
        }
      } catch (e) {
        if (alive && e.name !== "AbortError") {
          setConnection("offline");
          retryTimer = setTimeout(connect, 1500);
        }
      }
    }
    connect();
    return () => {
      alive = false;
      clearTimeout(scheduled);
      clearTimeout(retryTimer);
      requestController?.abort();
      streamController.abort();
    };
  }, [trainingId, roundId, groupId]);
  const refresh = useCallback(() => refreshRef.current(), []);
  return { snapshot, connection, error, refresh };
}
