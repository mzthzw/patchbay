import { startTransition, useEffect, useState } from "react";

/** How many of a list to draw so far: none at first, then one more a frame, so that what moves on the page is not held up. */
export function useBits(of: number): number {
  const [n, set] = useState(0);
  useEffect(() => { if (n >= of) return; const f = requestAnimationFrame(() => startTransition(() => set(n + 1))); return () => cancelAnimationFrame(f); }, [n, of]);
  return n;
}
