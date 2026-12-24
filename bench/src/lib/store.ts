import { useSyncExternalStore } from "react";

export interface Store<T> { get(): T; set(next: Partial<T> | ((now: T) => Partial<T>)): void; on(fn: () => void): () => void; use<U>(pick: (now: T) => U): U }

/** One object, many readers. `pick` must give back the same thing when nothing it reads has changed. */
export function store<T extends object>(first: T): Store<T> {
  let now = first; const heard = new Set<() => void>();
  const on = (fn: () => void) => { heard.add(fn); return () => void heard.delete(fn); };
  return {
    get: () => now, on,
    set(next) { const part = typeof next === "function" ? next(now) : next; let same = true; for (const k in part) if (!Object.is(part[k], now[k])) { same = false; break; } if (same) return; now = { ...now, ...part }; for (const fn of [...heard]) fn(); },
    use: (pick) => useSyncExternalStore(on, () => pick(now)),
  };
}
