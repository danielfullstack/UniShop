import { useEffect, useState } from "react";

export function useAdminQuery(load, onError, externalRevision = null) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ load, revision, externalRevision, data });
      },
      (error) => {
        if (!controller.signal.aborted) {
          onError(error);
          setResult({ load, revision, externalRevision, error });
        }
      },
    );
    return () => controller.abort();
  }, [load, onError, revision, externalRevision]);

  const current = result?.load === load && result.revision === revision && result.externalRevision === externalRevision ? result : null;
  return { data: current?.data, error: current?.error, loading: current === null, refresh: () => setRevision((n) => n + 1) };
}
