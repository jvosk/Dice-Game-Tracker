import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { GameScreen } from './GameScreen';
import { addRequest, addUndo, startLog } from './log';
import { mississippiMarbles, replay, type EventLog, type Request } from './rules';
import { ResultScreen } from './ResultScreen';
import { SetupScreen } from './SetupScreen';
import { loadGame, saveGame } from './storage';
import { keepAwake } from './wakeLock';

// A function, because just reading localStorage throws when it is blocked.
const store = () => window.localStorage;

export function App() {
  const [loaded] = useState(() => loadGame(store));
  const [log, setLog] = useState<EventLog | null>(loaded.status === 'game' ? loaded.log : null);
  // Two quick taps can land before a redraw, so presses read the log from here.
  const latest = useRef(log);
  const [settingUp, setSettingUp] = useState(false);
  const [saved, setSaved] = useState(true);
  const state = useMemo(() => log && replay(log), [log]);

  useEffect(() => keepAwake(() => {}), []);

  // The app may be open twice, say installed and in a tab. Follow the other one.
  useEffect(() => {
    const onStorage = () => {
      const other = loadGame(store);
      if (other.status !== 'game') return;
      latest.current = other.log;
      setLog(other.log);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update = (next: EventLog) => {
    if (next === latest.current) return;
    latest.current = next;
    setLog(next);
    setSaved(saveGame(store, next));
  };
  const press = (request: Request) => update(addRequest(latest.current!, Date.now(), request));
  const undo = () => update(addUndo(latest.current!, Date.now()));
  const start = (names: string[], target: number) => {
    update(startLog(names, target, Date.now()));
    setSettingUp(false);
  };

  if (!log || !state || settingUp) {
    return (
      <SetupScreen
        names={state?.players.map((p) => p.name) ?? []}
        target={state?.settings.target ?? mississippiMarbles.target}
        unreadable={!log && loaded.status === 'unreadable'}
        inProgress={!!state && state.phase !== 'over'}
        onStart={start}
        onCancel={state ? () => setSettingUp(false) : null}
      />
    );
  }

  const newGame = () => setSettingUp(true);
  const Screen = state.phase === 'over' ? ResultScreen : GameScreen;
  return (
    <>
      {!saved && (
        <p class="warning" role="alert">
          This phone isn’t saving the game. Keep this page open.
        </p>
      )}
      <Screen log={log} state={state} onPress={press} onUndo={undo} onNewGame={newGame} />
    </>
  );
}
