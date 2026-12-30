import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ChartScreen } from './ChartScreen';
import { GameScreen } from './GameScreen';
import { HistoryScreen } from './HistoryScreen';
import { addRequest, addUndo, startLog } from './log';
import { mississippiMarbles, replay, type EventLog, type Request, type Settings } from './rules';
import { enrol, loadPeople, merge, personAt, reseat, savePeople } from './people';
import type { People, Person, Seat } from './people';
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
  const [people, setPeople] = useState(() => loadPeople(store));
  const [settingUp, setSettingUp] = useState(() => loadDraft(store) !== null);
  const [view, setView] = useState<'game' | 'chart' | 'settings'>('game');
  // Opens over any other screen, which is back as it was when this closes.
  const [history, setHistory] = useState(false);
  const [saved, setSaved] = useState(true);
  const state = useMemo(() => log && replay(log), [log]);

  useEffect(() => keepAwake(() => {}), []);

  // The app may be open twice, say installed and in a tab. Follow the other one.
  useEffect(() => {
    const onStorage = () => {
      setPeople(loadPeople(store));
      const other = loadGame(store);
      if (other.status !== 'game') return;
      latest.current = other.log;
      setLog(other.log);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /** An import can add presses to the open game, but must not drop any that couldn't be saved. */
  const onImport = () => {
    setPeople(loadPeople(store));
    const stored = loadGame(store);
    if (stored.status !== 'game' || stored.log.length <= (latest.current?.length ?? 0)) return;
    latest.current = stored.log;
    setLog(stored.log);
  };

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
  const changePeople = (next: People) => {
    setPeople(next);
    setSaved(savePeople(store, next));
  };
  /** Finds these names on the saved list, adding any new ones. */
  const seat = (names: readonly string[]): Seat[] => {
    const enrolled = enrol(people, names);
    if (enrolled.people !== people) changePeople(enrolled.people);
    return enrolled.seats;
  };
  /** False if the phone refused to save it. */
  const mergePeople = (id: string, into: Person): boolean => {
    const left = merge(store, people, id, into);
    if (!left) return false;
    setPeople(left);
    if (latest.current) update(reseat(latest.current, id, into));
    return true;
  };
  const start = (names: string[], target: number, chosen: Settings) => {
    update(startLog(seat(names), target, Date.now(), chosen));
    setView('game');
    closeSetup();
  };

  if (history) {
    const playing = log && state?.phase !== 'over' ? log[0]!.at : null;
    return (
      <HistoryScreen
        store={store}
        playing={playing}
        people={people}
        onImport={onImport}
        onClose={() => setHistory(false)}
      />
    );
  }
  const openHistory = () => setHistory(true);

  if (!log || !state || settingUp) {
    const initial = {
      rules,
      names: state?.players.map((p) => personAt(people, p)?.name ?? p.name) ?? [],
      adding: '',
      target: String(rules.target),
      ...loadDraft(store),
    };
    return (
      <SetupScreen
        initial={initial}
        store={store}
        people={people}
        onPeople={changePeople}
        onMerge={mergePeople}
        onChange={(draft) => saveDraft(store, draft)}
        unreadable={!log && loaded.status === 'unreadable'}
        inProgress={!!state && state.phase !== 'over'}
        onStart={start}
        onHistory={openHistory}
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
    if (state.phase === 'over') {
      return <ResultScreen {...shared} onNewGame={newGame} onHistory={openHistory} />;
    }
    if (view === 'settings') {
      const more = { people, onSeat: seat, onNewGame: newGame, onHistory: openHistory, onClose: close };
      return <SettingsScreen {...shared} {...more} />;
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
