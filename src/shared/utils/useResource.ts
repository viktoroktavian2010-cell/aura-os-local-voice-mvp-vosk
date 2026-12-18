import { useEffect, useState } from 'react';

export interface ResourceState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

export function useResource<T>(loader: () => Promise<T>, revision: number): ResourceState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    loader().then((result) => {
      if (live) setData(result);
    }).catch((reason: unknown) => {
      if (live) setError(reason instanceof Error ? reason.message : 'Неизвестная ошибка IndexedDB.');
    }).finally(() => {
      if (live) setLoading(false);
    });
    return () => { live = false; };
  }, [loader, revision, retryToken]);

  return { data, loading, error, retry: () => setRetryToken((token) => token + 1) };
}
