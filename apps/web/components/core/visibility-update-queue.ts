import { startTransition } from "react";

/** Height transitions move many virtual rows at once. Defer hiding until motion ends, while mounting entering rows immediately. */
export function createVisibilityUpdateQueue() {
  const locks = new Set<symbol>();
  const pending = new Map<Element, () => void>();
  return {
    schedule(target: Element, update: () => void, options?: { deferWhilePaused?: boolean }) {
      if (locks.size && options?.deferWhilePaused !== false) {
        pending.set(target, update);
      } else {
        pending.delete(target);
        startTransition(update);
      }
    },
    cancel(target: Element) {
      pending.delete(target);
    },
    pause() {
      const lock = Symbol();
      locks.add(lock);
      return () => {
        if (!locks.delete(lock) || locks.size) return;
        const updates = [...pending.values()];
        pending.clear();
        startTransition(() => updates.forEach((update) => update()));
      };
    },
  };
}
