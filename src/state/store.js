// Single app state with subscribe. Pure: usable in Node tests.
export function createStore(initial) {
  let state = structuredClone(initial);
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      for (const fn of subs) fn(state);
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
