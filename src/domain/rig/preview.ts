// Start static. A late initial read must never override a newer OS event.
// Recheck on foreground because Android can change settings while suspended.
export function watchMotion(
  readReduced: () => Promise<boolean>,
  onAllowed: (allowed: boolean) => void,
) {
  let version = 0;
  let active = false;
  function foreground(next: boolean) {
    active = next;
    const request = ++version;
    onAllowed(false);
    if (active) {
      void readReduced().then(reduced => {
        if (version === request) onAllowed(reduced === false);
      }).catch(() => { /* Unknown preferences leave the preview static. */ });
    }
  }
  function preference(reduced: boolean) {
    version++;
    onAllowed(active && reduced === false);
  }
  function dispose() {
    active = false;
    version++;
  }
  return { foreground, preference, dispose };
}
