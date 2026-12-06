/** Tracks requests owned by one mounted account screen. No network is cancelled. */
export function createRequestGuard() {
  let mounted = false;
  let focused = false;
  let lifetime = 0;
  let visit = 0;
  const sequences = new Map<string, number>();

  return {
    mount() {
      mounted = true;
      lifetime += 1;
    },
    unmount() {
      mounted = false;
      focused = false;
      visit += 1;
      sequences.clear();
    },
    focus() {
      focused = true;
      visit += 1;
    },
    blur() {
      focused = false;
      visit += 1;
    },
    isFocused: () => mounted && focused,
    invalidate(channel: string) {
      sequences.set(channel, (sequences.get(channel) ?? 0) + 1);
    },
    begin(channel: string) {
      const sequence = (sequences.get(channel) ?? 0) + 1;
      const requestLifetime = lifetime;
      const requestVisit = visit;
      sequences.set(channel, sequence);
      const isCurrent = () => mounted && lifetime === requestLifetime && sequences.get(channel) === sequence;
      return {
        isCurrent,
        isFocused: () => isCurrent() && focused && visit === requestVisit,
      };
    },
  };
}
