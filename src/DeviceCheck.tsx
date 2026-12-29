import { useEffect, useState } from 'preact/hooks';
import { displayMode } from './displayMode';
import { keepAwake } from './wakeLock';

const read = () => ({
  size: `${window.innerWidth} × ${window.innerHeight}`,
  ratio: Number(window.devicePixelRatio.toFixed(3)),
  mode: displayMode((query) => window.matchMedia(query).matches),
});

/** Stage 1 only: replace this with the real app in stage 3. */
export function DeviceCheck() {
  const [info, setInfo] = useState(read);
  const [awake, setAwake] = useState(false);
  const [key, setKey] = useState('none yet');

  useEffect(() => {
    const update = () => setInfo(read());
    const onKey = (event: KeyboardEvent) => setKey(event.code || `no code (${event.key})`);
    window.addEventListener('resize', update);
    window.addEventListener('keydown', onKey);
    const release = keepAwake(setAwake);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('keydown', onKey);
      release();
    };
  }, []);

  return (
    <main>
      <h1>Device check</h1>
      <dl>
        <dt>Screen size (CSS px)</dt>
        <dd data-testid="size">{info.size}</dd>
        <dt>Pixel ratio</dt>
        <dd>{info.ratio}</dd>
        <dt>Display mode</dt>
        <dd data-testid="mode">{info.mode}</dd>
        <dt>Screen kept awake</dt>
        <dd>{awake ? 'yes' : 'no'}</dd>
        <dt>Last key pressed</dt>
        <dd data-testid="key">{key}</dd>
      </dl>
    </main>
  );
}
