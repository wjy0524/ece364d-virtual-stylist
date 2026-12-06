import { useCallback, useLayoutEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { createRequestGuard } from './request-guard';

/**
 * Use inside a component keyed by account ID. Reads belong to a focus visit;
 * mutations can finish for that account without navigating a different screen.
 */
export function useScreenRequests() {
  const [guard] = useState(createRequestGuard);

  useLayoutEffect(() => {
    guard.mount();
    return () => guard.unmount();
  }, [guard]);

  useFocusEffect(useCallback(() => {
    guard.focus();
    return () => guard.blur();
  }, [guard]));

  return guard;
}
