import { useCallback, useEffect, useState } from 'react';
import { toErrorState } from '../../utils/errorState';

// Loads one staff list or record, with loading and error state and a reload after each action.
// `run` must be stable (useCallback): a new function means a new load.
export default function useStaffLoad(run) {
  const [state, setState] = useState({ data: null, loading: true, error: null });

  const reload = useCallback(() => {
    setState((current) => ({ ...current, loading: true, error: null }));
    return run()
      .then((data) => setState({ data, loading: false, error: null }))
      .catch((error) => setState((current) => ({ ...current, loading: false, error: toErrorState(error, 'staff.loadError') })));
  }, [run]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { ...state, reload, setData: (data) => setState((current) => ({ ...current, data })) };
}

// Runs one staff action (hide, suspend, approve…), keeping its error for the row that asked.
export async function runAction(action, { onDone, onError }) {
  try {
    const result = await action();
    onDone?.(result);
    return true;
  } catch (error) {
    onError?.(toErrorState(error, 'staff.actionError'));
    return false;
  }
}
