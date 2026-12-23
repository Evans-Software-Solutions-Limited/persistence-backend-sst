import { useEffect, useReducer } from "react";

const MINUTE = 60_000;

/**
 * Renders again as each minute starts, for a screen whose rows depend on the
 * time ("in 2 h", a session that has just ended, a new day).
 */
export function useMinuteTick(): void {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(
        () => {
          tick();
          wait();
        },
        MINUTE - (Date.now() % MINUTE),
      );
    };
    wait();
    return () => clearTimeout(timer);
  }, []);
}
