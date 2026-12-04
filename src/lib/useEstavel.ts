import { useCallback, useLayoutEffect, useRef } from "react";

// Devolve uma função com identidade fixa que sempre chama a versão mais
// recente de `fn`. Serve para passar handlers a componentes com React.memo
// sem que eles re-renderizem a cada mudança de estado do pai.
export function useEstavel<A extends unknown[], R>(
  fn: (...args: A) => R
): (...args: A) => R {
  const ref = useRef(fn);

  useLayoutEffect(() => {
    ref.current = fn;
  });

  return useCallback((...args: A) => ref.current(...args), []);
}
