import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

/** Завантажує дані з API. reload() оновлює їх без миготіння сторінки. */
export function useLoad(path) {
  const [state, setState] = useState({ path: null, data: null, error: null });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const n = ++latest.current;
    try {
      const data = path ? await api.get(path) : null;
      if (n === latest.current) setState({ path, data, error: null });
    } catch (e) {
      if (n === latest.current) setState((s) => ({ path, data: s.data, error: e.message }));
    }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  const setData = (data) => { latest.current++; setState({ path, data, error: null }); };
  return { data: state.data, error: state.error, reload, setData };
}

/** Виконує дію, запам'ятовує помилку та блокує повторне натискання. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error, setError };
}
