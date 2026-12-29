/**
 * Keeps the screen on while the page is visible. The browser drops the lock
 * whenever the page is hidden, so it is requested again on every return.
 */
export function keepAwake(onChange: (held: boolean) => void): () => void {
  let lock: WakeLockSentinel | null = null;
  let stopped = false;
  let pending = false;

  const request = async () => {
    const held = lock !== null && !lock.released;
    if (stopped || pending || held || document.visibilityState !== 'visible') return;
    if (!('wakeLock' in navigator)) return;
    pending = true;
    try {
      const next = await navigator.wakeLock.request('screen');
      if (stopped) {
        void next.release();
        return;
      }
      lock = next;
      next.addEventListener('release', () => onChange(false));
      onChange(true);
    } catch {
      onChange(false); // refused, for example in battery saver
    } finally {
      pending = false;
    }
  };

  // The first tap is a second chance if the request on load was refused.
  document.addEventListener('visibilitychange', request);
  document.addEventListener('pointerup', request);
  void request();

  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', request);
    document.removeEventListener('pointerup', request);
    void lock?.release();
  };
}
