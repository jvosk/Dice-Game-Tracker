import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ChartScreen } from './ChartScreen';
import { GameScreen } from './GameScreen';
import { addRequest, addUndo, startLog } from './log';
import { mississippiMarbles, replay, sameRules, type EventLog, type Request } from './rules';
import { ResultScreen } from './ResultScreen';
import { SettingsScreen } from './SettingsScreen';
import { SetupScreen } from './SetupScreen';
import { loadDraft, loadGame, saveDraft, saveGame } from './storage';
import { keepAwake } from './wakeLock';

// A function, because just reading localStorage throws when it is blocked.
const store = () => window.localStorage;

export function App() {
  const [loaded] = useState(() => loadGame(store));
  const [log, setLog] = useState<EventLog | null>(loaded.status === 'game' ? loaded.log : null);
  // Two quick taps can land before a redraw, so presses read the log from here.
  const latest = useRef(log);
  const [settingUp, setSettingUp] = useState(() => loadDraft(store) !== null);
  const [view, setView] = useState<'game' | 'chart' | 'settings'>('game');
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
  const press = (request: Request) => {
    update(addRequest(latest.current!, Date.now(), request));
    // Removing players can end the game, which leaves nothing to set.
    if (replay(latest.current!).phase === 'over') setView('game');
  };
  const undo = () => update(addUndo(latest.current!, Date.now()));
  // House rules carry over to the next game, like the names and the target.
  const rules = state?.nextSettings ?? state?.settings ?? mississippiMarbles;
  const closeSetup = () => {
    saveDraft(store, null);
    setSettingUp(false);
  };
  const start = (names: string[], target: number) => {
    update(startLog(names, target, Date.now(), rules));
    setView('game');
    closeSetup();
  };

  if (!log || !state || settingUp) {
    const initial = loadDraft(store) ?? {
      names: state?.players.map((p) => p.name) ?? ['', ''],
      target: String(rules.target),
    };
    return (
      <SetupScreen
        initial={initial}
        onChange={(draft) => saveDraft(store, draft)}
        unreadable={!log && loaded.status === 'unreadable'}
        houseRules={!sameRules(rules, mississippiMarbles)}
        inProgress={!!state && state.phase !== 'over'}
        onStart={start}
        onCancel={state ? closeSetup : null}
      />
    );
  }

  const newGame = () => {
    setView('game');
    setSettingUp(true);
  };
  const shared = { log, state, onPress: press, onUndo: undo, onChart: () => setView('chart') };
  const close = () => setView('game');
  const screen = () => {
    if (view === 'chart') return <ChartScreen state={state} onClose={close} />;
    if (state.phase === 'over') return <ResultScreen {...shared} onNewGame={newGame} />;
    if (view === 'settings') {
      return <SettingsScreen {...shared} onNewGame={newGame} onClose={close} />;
    }
    return <GameScreen {...shared} onSettings={() => setView('settings')} />;
  };
  return (
    <>
      {!saved && (
        <p class="warning" role="alert">
          This phone isn’t saving the game. Keep this page open.
        </p>
      )}
      {screen()}
    </>
  );
}
