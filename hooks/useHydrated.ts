import { useSyncExternalStore } from "react";

const subscribe = () => () => undefined;

/**
 * False in server HTML and until React has attached. Forms disable their
 * fieldset with it: text typed before that would be lost.
 */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
