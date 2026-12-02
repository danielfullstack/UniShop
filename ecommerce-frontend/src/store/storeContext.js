import { createContext, useContext, useEffect, useState } from "react";

export const StoreCatalogContext = createContext(null);

export function useStoreCategories() {
  return useContext(StoreCatalogContext);
}

export function useStoreRequest(load) {
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ load, revision, data }); },
      (error) => { if (!controller.signal.aborted) setResult({ load, revision, error }); },
    );
    return () => controller.abort();
  }, [load, revision]);

  const current = result?.load === load && result.revision === revision ? result : null;
  return { data: current?.data, error: current?.error, loading: !current, retry: () => setRevision((n) => n + 1) };
}

export const StoreEditorialContext = createContext(null);
export function useStoreEditorial() {
  return useContext(StoreEditorialContext);
}
